import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  ASPECT, H, W, coarseAt, hillshade, loadDay, loadTerrain, paint, rainColor, css,
  type Day, type DayGrid, type Terrain,
} from '@/lib/grid';
import contours from '@/data/contours.json';

export interface Hover { row: number; col: number; elev: number; coarse: number; pred: number }

interface Props {
  base: string;
  day: Day;
  /** CSS clip-path for the 250 m layer; the raw satellite layer shows everywhere else. */
  clip: string;
  gauges?: boolean;
  label: string;
  onHover?: (h: Hover | null) => void;
  onMove?: (x: number, y: number) => void;
  children?: ReactNode;
}

/** The island twice, stacked: raw IMERG cells below, the network's 250 m field above. */
export default function RainMap({ base, day, clip, gauges, label, onHover, onMove, children }: Props) {
  const below = useRef<HTMLCanvasElement>(null);
  const above = useRef<HTMLCanvasElement>(null);
  const data = useRef<{ terrain: Terrain; grid: DayGrid } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let live = true;
    Promise.all([loadTerrain(base), loadDay(base, day.date)]).then(([terrain, grid]) => {
      if (!live || !below.current || !above.current) return;
      data.current = { terrain, grid };
      const shade = hillshade(terrain);
      paint(below.current, terrain, shade, (_, r, c) => rainColor(coarseAt(day, r, c)));
      paint(above.current, terrain, shade, (i) => rainColor(grid.pred[i]));
      setState('ready');
    }).catch(() => live && setState('error'));
    return () => { live = false; };
  }, [base, day]);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
    onMove?.(x, y);
    if (!onHover || !data.current) return;
    const row = Math.floor(y * H), col = Math.floor(x * W), i = row * W + col;
    const { terrain, grid } = data.current;
    const inside = row >= 0 && row < H && col >= 0 && col < W && terrain.land[i];
    onHover(inside ? { row, col, elev: terrain.elev[i], coarse: coarseAt(day, row, col), pred: grid.pred[i] } : null);
  };

  return (
    <div className="relative w-full select-none" style={{ aspectRatio: ASPECT, touchAction: 'pan-y' }}
      role="img" aria-label={label} onPointerMove={move} onPointerDown={move} onPointerLeave={() => onHover?.(null)}>
      <canvas ref={below} className="absolute inset-0 h-full w-full" />
      <canvas ref={above} className="absolute inset-0 h-full w-full" style={{ clipPath: clip }} />
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" fill="none" aria-hidden>
        {Object.entries(contours).map(([level, d]) => (
          <path key={level} d={d} vectorEffect="non-scaling-stroke"
            stroke={level === 'coast' ? '#12303f' : '#b8552b'} strokeOpacity={level === 'coast' ? 0.8 : 0.35}
            strokeWidth={level === 'coast' ? 1.2 : 0.8} />
        ))}
      </svg>
      {gauges && day.gauges.map((g) => (
        <span key={g.name + g.row} aria-hidden className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rust"
          style={{ left: `${(g.col / W) * 100}%`, top: `${(g.row / H) * 100}%`, background: css(rainColor(g.mm)) }} />
      ))}
      {children}
      {state !== 'ready' && (
        <p className="note absolute inset-0 grid place-items-center" role="status">
          {state === 'error' ? 'The map data did not load. Reload the page to try again.' : 'Drawing the island…'}
        </p>
      )}
    </div>
  );
}
