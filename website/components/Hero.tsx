import { useEffect, useRef, useState } from 'react';
import RainMap from './RainMap';
import RainLegend from './RainLegend';
import { ASPECT, H, W, lonLatToCell } from '@/lib/grid';
import { DAYS, longDate, wettest } from '@/lib/days';

const PLACES: [string, number, number, string?][] = [
  ['Mauna Kea', -155.468, 19.821, '4,207 m'],
  ['Mauna Loa', -155.602, 19.475, '4,169 m'],
  ['Hilo', -155.09, 19.71],
  ['Kailua-Kona', -155.99, 19.64],
];

export default function Hero({ basePath }: { basePath: string }) {
  const [lens, setLens] = useState({ x: 0.66, y: 0.4 });
  const touched = useRef(false);

  // Until someone takes hold of it, the lens drifts slowly along the wet windward coast.
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let id = 0;
    const tick = (t: number) => {
      if (touched.current) return;
      setLens({ x: 0.6 + 0.16 * Math.sin(t / 2900), y: 0.45 + 0.2 * Math.sin(t / 4100) });
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  const r = 19; // lens radius, % of map width
  const day = DAYS[wettest];
  return (
    <header id="top" className="overflow-hidden border-b border-rule bg-sea">
      <div className="wrap grid items-center gap-8 py-10 lg:grid-cols-[5fr_6fr] lg:py-14">
        <div>
          <h1 className="text-5xl font-medium leading-[1.05] sm:text-6xl xl:text-7xl">
            Sharpening satellite rain over Hawai&#699;i
          </h1>
          <p className="mt-6 max-w-lg text-xl">
            Satellites see rain in blocks 10&nbsp;km wide. A dual-branch neural network combines them with
            cloud and terrain to estimate daily rainfall every 250&nbsp;m on the Big Island.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#live" className="btn btn-solid">Run the model</a>
            <a href="https://github.com/bikal3/dual-branch-unet-precip" target="_blank" rel="noopener noreferrer" className="btn">Code on GitHub</a>
          </div>
          <p className="mt-6 text-muted">
            By <a href="https://bikal3.com.np/" target="_blank" rel="noopener noreferrer" className="link">Bikal Shrestha</a>
          </p>
        </div>
        <figure className="relative mx-auto w-full max-w-[34rem]">
          <RainMap base={basePath} day={day}
            label={`Map of the Big Island on ${longDate(day.date)}. Coarse satellite rainfall cells, with a movable lens showing the 250 metre prediction.`}
            clip={`ellipse(${r}% ${r * ASPECT}% at ${lens.x * 100}% ${lens.y * 100}%)`}
            onMove={(x, y) => { touched.current = true; setLens({ x, y }); }}>
            <span aria-hidden className="pointer-events-none absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink shadow-[0_0_0_4px_rgba(238,243,243,.65)]"
              style={{ width: `${r * 2}%`, left: `${lens.x * 100}%`, top: `${lens.y * 100}%` }} />
            {PLACES.map(([name, lon, lat, height]) => {
              const { row, col } = lonLatToCell(lon, lat);
              return (
                <span key={name} aria-hidden className="pointer-events-none absolute -translate-y-1/2 whitespace-nowrap text-sm font-bold leading-tight [text-shadow:0_0_3px_#eef3f3,0_0_3px_#eef3f3,0_0_6px_#eef3f3]"
                  style={{ left: `${(col / W) * 100}%`, top: `${(row / H) * 100}%` }}>
                  {height ? '▲ ' : '● '}{name}{height && <span className="block pl-4 font-normal">{height}</span>}
                </span>
              );
            })}
            <span aria-hidden className="water pointer-events-none absolute right-0 top-[8%] text-2xl">Pacific Ocean</span>
          </RainMap>
          <figcaption className="mt-4 flex flex-wrap items-start justify-between gap-4 text-base">
            <span className="max-w-[16rem]">{longDate(day.date)}. Move the lens: outside it is the satellite, inside is the network.</span>
            <RainLegend />
          </figcaption>
        </figure>
      </div>
    </header>
  );
}
