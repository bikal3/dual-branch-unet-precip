// A small, dependency-free forward pass of DualBranchUNet (src/models/unet.py).
// Batch norm is already folded into the convolution weights by scripts/export_samples.py.

export interface Tensor { c: number; n: number; data: Float32Array } // c channels of n × n
interface Layer { w: Float32Array; b: Float32Array; cin: number; cout: number; k: number }
export interface Stage { id: string; out: Tensor }

export const CHIP = 32;
const WIDTHS = [32, 64, 128];

/** Every weighted layer, in the order export_samples.py writes them: [in, out, kernel]. */
export const LAYERS: [number, number, number][] = [
  ...[2, 3].flatMap((c0) => WIDTHS.flatMap((c, i): [number, number, number][] => [[i ? WIDTHS[i - 1] : c0, c, 3], [c, c, 3]])),
  [256, 256, 3], [256, 256, 3],
  ...[128, 64, 32].flatMap((c): [number, number, number][] => [[c * 2, c, 2], [c, c, 3], [c, c, 3]]),
  [32, 1, 1],
];

export function halfToFloat(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15);
}

export function parseWeights(buf: ArrayBuffer): Layer[] {
  const raw = new Uint16Array(buf);
  let at = 0;
  const take = (n: number) => Float32Array.from(raw.subarray(at, (at += n)), halfToFloat);
  const layers = LAYERS.map(([cin, cout, k]) => ({ cin, cout, k, w: take(cin * cout * k * k), b: take(cout) }));
  if (at !== raw.length) throw new Error(`weights.bin holds ${raw.length} values, expected ${at}`);
  return layers;
}

function conv(x: Tensor, { w, b, cin, cout, k }: Layer, relu = true): Tensor {
  const { n } = x, p = k >> 1, m = n + 2 * p;
  const pad = new Float32Array(cin * m * m);
  for (let c = 0; c < cin; c++) for (let r = 0; r < n; r++) {
    pad.set(x.data.subarray((c * n + r) * n, (c * n + r + 1) * n), (c * m + r + p) * m + p);
  }
  const out = new Float32Array(cout * n * n);
  for (let o = 0; o < cout; o++) {
    const oo = o * n * n;
    for (let c = 0; c < cin; c++) for (let kr = 0; kr < k; kr++) for (let kc = 0; kc < k; kc++) {
      const v = w[((o * cin + c) * k + kr) * k + kc];
      for (let r = 0; r < n; r++) {
        const src = (c * m + r + kr) * m + kc, dst = oo + r * n;
        for (let q = 0; q < n; q++) out[dst + q] += v * pad[src + q];
      }
    }
    for (let i = oo; i < oo + n * n; i++) {
      const v = out[i] + b[o];
      out[i] = relu && v < 0 ? 0 : v;
    }
  }
  return { c: cout, n, data: out };
}

/** ConvTranspose2d(kernel 2, stride 2). PyTorch stores these weights as [in, out, 2, 2]. */
function upsample(x: Tensor, { w, b, cin, cout }: Layer): Tensor {
  const { n } = x, m = n * 2, out = new Float32Array(cout * m * m);
  for (let o = 0; o < cout; o++) out.fill(b[o], o * m * m, (o + 1) * m * m);
  for (let c = 0; c < cin; c++) for (let o = 0; o < cout; o++) for (let kr = 0; kr < 2; kr++) for (let kc = 0; kc < 2; kc++) {
    const v = w[((c * cout + o) * 2 + kr) * 2 + kc];
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      out[(o * m + r * 2 + kr) * m + q * 2 + kc] += v * x.data[(c * n + r) * n + q];
    }
  }
  return { c: cout, n: m, data: out };
}

function pool({ c, n, data }: Tensor): Tensor {
  const m = n / 2, out = new Float32Array(c * m * m);
  for (let k = 0; k < c; k++) for (let r = 0; r < m; r++) for (let q = 0; q < m; q++) {
    const i = (k * n + r * 2) * n + q * 2;
    out[(k * m + r) * m + q] = Math.max(data[i], data[i + 1], data[i + n], data[i + n + 1]);
  }
  return { c, n: m, data: out };
}

/** input: 5 × 32 × 32, encoded as in station_dataset.encode_inputs. Output is log1p(mm). */
export function forward(layers: Layer[], input: Float32Array): { output: Float32Array; stages: Stage[] } {
  let i = 0;
  const stages: Stage[] = [];
  const keep = (id: string, out: Tensor) => { stages.push({ id, out }); return out; };
  const block = (x: Tensor) => { const a = conv(x, layers[i++]); return conv(a, layers[i++]); };
  const area = CHIP * CHIP;

  const [f1, f2] = [input.subarray(0, 2 * area), input.subarray(2 * area)].map((data, b) => {
    let x: Tensor = { c: data.length / area, n: CHIP, data };
    for (let s = 1; s <= 3; s++) x = pool(keep(`b${b + 1}e${s}`, block(x)));
    return x;
  });
  const fused = new Float32Array(f1.data.length * 2);
  fused.set(f1.data);
  fused.set(f2.data, f1.data.length);
  let x = keep('bottleneck', block({ c: 256, n: f1.n, data: fused }));
  for (let s = 1; s <= 3; s++) {
    x = upsample(x, layers[i++]);
    x = keep(`d${s}`, block(x));
  }
  return { output: conv(x, layers[i], false).data, stages };
}
