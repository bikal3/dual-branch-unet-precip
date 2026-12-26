import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import RainMap from './RainMap';
import RainLegend from './RainLegend';
import { ASPECT, H, W, css, loadDay, loadTerrain, rainColor, ramp, type DayGrid, type Terrain } from '@/lib/grid';
import { DAYS, wettest } from '@/lib/days';
import { clampPatch, patchInput, type Tweaks } from '@/lib/patch';
import { CHIP, type Stage } from '@/lib/unet';
import { createWorker } from '@/lib/createWorker';

interface Result { output: Float32Array; stages: Stage[]; ms: number }
const NORMAL: Tweaks = { rain: 1, cloud: null, flat: false };
const STAGE_NAMES: Record<string, string> = {
  b1e1: 'Weather 1', b1e2: 'Weather 2', b1e3: 'Weather 3', b2e1: 'Terrain 1', b2e2: 'Terrain 2', b2e3: 'Terrain 3',
  bottleneck: 'Fusion', d1: 'Decoder 1', d2: 'Decoder 2', d3: 'Decoder 3',
};
const mean = (a: Float32Array) => a.reduce((s, v) => s + Math.expm1(Math.min(Math.max(v, 0), 7)), 0) / a.length;

/** The four most active channels of one stage, side by side. */
function Activations({ stage }: { stage: Stage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const { c, n, data } = stage.out, ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const spread = Array.from({ length: c }, (_, k) => {
      const ch = data.subarray(k * n * n, (k + 1) * n * n);
      let lo = Infinity, hi = -Infinity;
      ch.forEach((v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); });
      return { ch, lo, hi };
    }).sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo)).slice(0, 4);
    const img = ctx.createImageData(n * 2, n * 2);
    spread.forEach(({ ch, lo, hi }, k) => ch.forEach((v, i) => {
      const x = (i % n) + (k % 2) * n, y = ((i / n) | 0) + (k >> 1) * n;
      img.data.set([...ramp((v - lo) / (hi - lo || 1)), 255], (y * n * 2 + x) * 4);
    }));
    ctx.putImageData(img, 0, 0);
  }, [stage]);
  const { n } = stage.out;
  return (
    <figure>
      <canvas key={n} ref={ref} width={n * 2} height={n * 2} className="aspect-square w-full [image-rendering:pixelated]" aria-hidden />
      <figcaption className="mt-1 text-base leading-tight">{STAGE_NAMES[stage.id]}<span className="num block text-sm text-muted">{n} × {n}</span></figcaption>
    </figure>
  );
}

export default function LiveModel({ basePath }: { basePath: string }) {
  const [on, setOn] = useState(false);
  const [spot, setSpot] = useState({ row: 150, col: 305 });
  const [tweaks, setTweaks] = useState(NORMAL);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const [grids, setGrids] = useState<{ terrain: Terrain; day: DayGrid } | null>(null);
  const worker = useRef<Worker | null>(null);
  const busy = useRef(false);
  const queued = useRef<Float32Array | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const day = DAYS[wettest];

  const send = (input: Float32Array) => {
    if (busy.current) { queued.current = input; return; } // keep only the newest request
    busy.current = true;
    worker.current?.postMessage({ id: 0, url: new URL(`${basePath}/data/weights.bin`, window.location.href).href, input });
  };

  const start = () => {
    setError(false);
    setOn(true);
    Promise.all([loadTerrain(basePath), loadDay(basePath, day.date)])
      .then(([terrain, d]) => setGrids({ terrain, day: d })).catch(() => setError(true));
    if (worker.current) return;
    const w = createWorker();
    w.onmessage = ({ data }) => {
      busy.current = false;
      if (data.error) { setError(true); return; }
      setError(false);
      setResult(data);
      if (queued.current) { const next = queued.current; queued.current = null; send(next); }
    };
    w.onerror = () => { busy.current = false; setError(true); };
    worker.current = w;
  };
  useEffect(() => () => worker.current?.terminate(), []);

  useEffect(() => {
    if (on && grids) send(patchInput(grids.terrain, grids.day, spot.row, spot.col, tweaks));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, grids, spot, tweaks]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !result) return;
    const img = ctx.createImageData(CHIP, CHIP);
    result.output.forEach((v, i) => img.data.set([...rainColor(Math.expm1(v)), 255], i * 4));
    ctx.putImageData(img, 0, 0);
  }, [result]);

  const place = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && !(e.buttons & 1)) return;
    const box = e.currentTarget.getBoundingClientRect();
    setSpot(clampPatch(((e.clientY - box.top) / box.height) * H - CHIP / 2, ((e.clientX - box.left) / box.width) * W - CHIP / 2));
  };
  const nudge = (e: KeyboardEvent) => {
    const [dr, dc] = ({ ArrowUp: [-8, 0], ArrowDown: [8, 0], ArrowLeft: [0, -8], ArrowRight: [0, 8] } as Record<string, number[]>)[e.key] ?? [0, 0];
    if (!dr && !dc) return;
    e.preventDefault();
    setSpot((s) => clampPatch(s.row + dr, s.col + dc));
  };

  return (
    <section id="live" className="py-20 sm:py-28">
      <div className="wrap">
        <h2>Run the network in your browser</h2>
        <p className="prose-col mt-6">
          This is the trained model, not a recording. Pick any 8&nbsp;km patch, change the weather or flatten the
          mountains, and it recalculates on your device.
        </p>
        {!on ? (
          <button className="btn btn-solid mt-8" onClick={start}>Load the model (4.6 MB)</button>
        ) : (
          <>
            <div className="mt-10 grid gap-10 md:grid-cols-2 lg:grid-cols-[5fr_4fr_4fr]">
              <div>
                <h3 className="text-xl">1. Choose a patch</h3>
                <div className="mt-3 cursor-crosshair" onPointerDown={place} onPointerMove={place}>
                  <RainMap base={basePath} day={day} clip="inset(0 0 0 100%)" label="Satellite rainfall map with a movable patch">
                    <span tabIndex={0} role="group" aria-label={`Patch at row ${spot.row}, column ${spot.col}. Use the arrow keys to move it.`} onKeyDown={nudge}
                      className="absolute border-[3px] border-rust shadow-[0_0_0_2px_#eef3f3]"
                      style={{ left: `${(spot.col / W) * 100}%`, top: `${(spot.row / H) * 100}%`, width: `${(CHIP / W) * 100}%`, height: `${(CHIP / H) * 100}%` }} />
                  </RainMap>
                </div>
              </div>
              <div>
                <h3 className="text-xl">2. Change the conditions</h3>
                <label className="mt-4 block">
                  <span className="flex justify-between"><span>Satellite rain</span><span className="num">× {tweaks.rain.toFixed(1)}</span></span>
                  <input type="range" className="h-11 w-full" min={0} max={4} step={0.1} value={tweaks.rain} onChange={(e) => setTweaks({ ...tweaks, rain: +e.target.value })} />
                </label>
                <label className="mt-2 block">
                  <span className="flex justify-between"><span>Cloud cover</span><span className="num">{tweaks.cloud === null ? 'as observed' : `${Math.round(tweaks.cloud * 100)}%`}</span></span>
                  <input type="range" className="h-11 w-full" min={0} max={1} step={0.05} value={tweaks.cloud ?? 0.5} onChange={(e) => setTweaks({ ...tweaks, cloud: +e.target.value })} />
                </label>
                <label className="mt-2 flex min-h-[44px] items-center gap-3">
                  <input type="checkbox" className="h-5 w-5 accent-rust" checked={tweaks.flat} onChange={(e) => setTweaks({ ...tweaks, flat: e.target.checked })} />
                  Flatten the terrain to sea level
                </label>
                <button className="btn mt-3" onClick={() => setTweaks(NORMAL)}>Reset to that day</button>
                <p className="note mt-4">Settings far from real weather push the network beyond anything it was trained on.</p>
              </div>
              <div>
                <h3 className="text-xl">3. Read the result</h3>
                <canvas ref={canvas} width={CHIP} height={CHIP} role="img" aria-label="Predicted rainfall for the patch"
                  className="mt-3 w-full max-w-[18rem] border border-ink" style={{ aspectRatio: ASPECT * (H / W), background: css([246, 248, 244]) }} />
                <p className="mt-3" aria-live="polite" data-testid="live-status">
                  {error ? <>The model did not load. <button className="link" onClick={start}>Try again</button></>
                    : result ? <><span className="num font-serif text-3xl">{mean(result.output).toFixed(1)} mm</span> on average, computed in {Math.round(result.ms)}&nbsp;ms</>
                      : 'Loading the weights…'}
                </p>
                <div className="mt-3"><RainLegend /></div>
              </div>
            </div>
            {result && (
              <div className="mt-14">
                <h3>What each stage sees</h3>
                <p className="prose-col mt-2">The four most active channels at each step, from edges and slopes to a coarse summary and back to a map.</p>
                <div className="mt-5 grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-10">
                  {result.stages.map((s) => <Activations key={s.id} stage={s} />)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
