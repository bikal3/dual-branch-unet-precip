// The 250 m grid every map on the site shares. Mirrors src/training/station_dataset.py.
export const H = 617;
export const W = 566;
export const WEST = -156.072;
export const NORTH = 20.27775;
export const RES = 0.00225;
/** Ground width of a cell is smaller than its height at 19.6° N, so maps are drawn slightly narrow. */
export const ASPECT = (W * Math.cos((19.58 * Math.PI) / 180)) / H;

const MAX_MM = 400;
const LOG_MAX = Math.log1p(MAX_MM);

export interface Terrain { elev: Float32Array; land: Uint8Array }
export interface DayGrid { imerg: Float32Array; cloud: Float32Array; pred: Float32Array }
export interface Gauge { name: string; row: number; col: number; mm: number; model: number }
export interface Day {
  date: string;
  meanGauge: number;
  coarse: { west: number; north: number; mm: number[][] };
  gauges: Gauge[];
}

export const decodeMm = (byte: number) => Math.expm1((byte / 255) * LOG_MAX);
export const lonLatToCell = (lon: number, lat: number) => ({ col: (lon - WEST) / RES, row: (NORTH - lat) / RES });

/** mm in the raw 0.1° satellite cell covering a grid cell. */
export function coarseAt(day: Day, row: number, col: number): number {
  const { west, north, mm } = day.coarse;
  const r = Math.floor((north - (NORTH - (row + 0.5) * RES)) / 0.1);
  const c = Math.floor((WEST + (col + 0.5) * RES - west) / 0.1);
  return mm[r]?.[c] ?? 0;
}

async function pixels(url: string): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  // These PNGs hold numbers, not colours: skip colour management.
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = Object.assign(document.createElement('canvas'), { width: W, height: H })
    .getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, W, H).data;
}

const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) {
    const p = make();
    p.catch(() => cache.delete(key)); // a failed download may be retried
    cache.set(key, p);
  }
  return cache.get(key) as Promise<T>;
}

export const loadTerrain = (base: string) => once<Terrain>('terrain', async () => {
  const px = await pixels(`${base}/data/terrain.png`);
  const elev = new Float32Array(H * W);
  const land = new Uint8Array(H * W);
  for (let i = 0; i < H * W; i++) {
    elev[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 10;
    land[i] = px[i * 4 + 2] > 127 ? 1 : 0;
  }
  return { elev, land };
});

export const loadDay = (base: string, date: string) => once<DayGrid>(date, async () => {
  const px = await pixels(`${base}/data/${date}.png`);
  const g = { imerg: new Float32Array(H * W), cloud: new Float32Array(H * W), pred: new Float32Array(H * W) };
  for (let i = 0; i < H * W; i++) {
    g.imerg[i] = decodeMm(px[i * 4]);
    g.cloud[i] = px[i * 4 + 1] / 255;
    g.pred[i] = decodeMm(px[i * 4 + 2]);
  }
  return g;
});

/** East and north gradients, matching numpy.gradient in station_dataset._topography. */
export function gradientAt(elev: Float32Array, row: number, col: number): [number, number] {
  const r0 = Math.max(row - 1, 0), r1 = Math.min(row + 1, H - 1);
  const c0 = Math.max(col - 1, 0), c1 = Math.min(col + 1, W - 1);
  const dy = 111320 * RES;
  const dx = dy * Math.cos((19.58 * Math.PI) / 180);
  return [
    (elev[row * W + c1] - elev[row * W + c0]) / ((c1 - c0) * dx),
    -(elev[r1 * W + col] - elev[r0 * W + col]) / ((r1 - r0) * dy),
  ];
}

// ── Colour ─────────────────────────────────────────────────────────────────
// One hue, light to dark, on a log scale: rainfall here spans 0 to over 100 mm.
type RGB = [number, number, number];
const STOPS: RGB[] = [[246, 248, 244], [190, 219, 231], [116, 176, 209], [49, 124, 171], [17, 78, 124], [7, 35, 68]];
export const RAIN_TICKS = [0, 1, 5, 20, 100];
const RAMP_MAX = Math.log1p(120);

export function ramp(t: number, stops: RGB[] = STOPS): RGB {
  const x = Math.min(Math.max(t, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2);
  return stops[i].map((a, k) => a + (stops[i + 1][k] - a) * (x - i)) as RGB;
}
export const rainPosition = (mm: number) => Math.min(Math.log1p(Math.max(mm, 0)) / RAMP_MAX, 1);
export const rainColor = (mm: number) => ramp(rainPosition(mm));
export const css = ([r, g, b]: RGB) => `rgb(${r | 0} ${g | 0} ${b | 0})`;
export const RAIN_GRADIENT = `linear-gradient(to right, ${STOPS.map((s) => css(s)).join(', ')})`;

/** Light from the north-west, 0.55 (shadow) to 1.1 (lit). */
export function hillshade({ elev }: Terrain): Float32Array {
  const out = new Float32Array(H * W);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const [e, n] = gradientAt(elev, r, c);
    const k = 2.2; // vertical exaggeration
    const light = (0.5 * k * e - 0.5 * k * n + 0.707) / Math.hypot(k * e, k * n, 1);
    out[r * W + c] = Math.min(1.1, 0.42 + 0.82 * light);
  }
  return out;
}

/** Paint any scalar field over shaded relief. Ocean stays transparent. */
export function paint(
  canvas: HTMLCanvasElement, terrain: Terrain, shade: Float32Array, color: (i: number, row: number, col: number) => RGB,
) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(W, H);
  for (let i = 0; i < H * W; i++) {
    if (!terrain.land[i]) continue;
    const [r, g, b] = color(i, (i / W) | 0, i % W);
    const s = shade[i];
    img.data.set([r * s, g * s, b * s, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
}
