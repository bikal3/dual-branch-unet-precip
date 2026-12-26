import { useEffect, useRef, useState } from 'react';
import { ASPECT, W, gradientAt, hillshade, loadDay, loadTerrain, paint, rainColor, ramp } from '@/lib/grid';
import { DAYS, longDate, wettest } from '@/lib/days';

type RGB = [number, number, number];
const GREY: RGB[] = [[74, 96, 107], [246, 248, 244]];
const LAND: RGB[] = [[226, 233, 224], [205, 178, 143], [184, 85, 43], [96, 40, 20]];
const SIGNED: RGB[] = [[31, 111, 156], [238, 240, 238], [184, 85, 43]]; // drops / flat / climbs

const BANDS = [
  { title: 'Satellite rain', source: 'NASA IMERG Early, V07B', res: '10 km', branch: 1, key: 'Blue is wetter' },
  { title: 'Cloud fraction', source: 'GOES-17, 4 looks a day', res: '2 km', branch: 1, key: 'White is cloudier' },
  { title: 'Elevation', source: '30 m terrain model', res: '30 m', branch: 2, key: 'Darker is higher' },
  { title: 'Rise to the east', source: 'Slope from elevation', res: '250 m', branch: 2, key: 'Red climbs, blue drops' },
  { title: 'Rise to the north', source: 'Slope from elevation', res: '250 m', branch: 2, key: 'Red climbs, blue drops' },
];

const STEPS = [
  ['Match the day', 'IMERG days run on UTC and the gauges on Hawaiian time, 10 hours behind. Two satellite days are blended to line up with each gauge day.'],
  ['Match the grid', 'Rain, cloud, terrain and gauges are all placed on one 250 m grid by their real coordinates.'],
  ['Match the units', 'Rain stays in millimetres on a fixed log scale, so a storm and a drizzle never look alike.'],
  ['Cut patches', 'Each training sample is a 32 × 32 cell patch, 8 km wide, with at least one gauge at a random spot inside it.'],
];

export default function Pipeline({ basePath }: { basePath: string }) {
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  const [failed, setFailed] = useState(false);
  const day = DAYS[wettest];

  useEffect(() => {
    Promise.all([loadTerrain(basePath), loadDay(basePath, day.date)]).then(([terrain, grid]) => {
      const flat = new Float32Array(terrain.elev.length).fill(1);
      const shade = hillshade(terrain);
      const slope = (axis: 0 | 1) => (_: number, r: number, c: number) => ramp(gradientAt(terrain.elev, r, c)[axis] * 1.6 + 0.5, SIGNED);
      const colors = [
        (i: number) => rainColor(grid.imerg[i]),
        (i: number) => ramp(grid.cloud[i], GREY),
        (i: number) => ramp(terrain.elev[i] / 4200, LAND),
        slope(0), slope(1),
      ];
      colors.forEach((color, k) => { const el = refs.current[k]; if (el) paint(el, terrain, k === 2 ? shade : flat, color); });
    }).catch(() => setFailed(true));
  }, [basePath, day]);

  return (
    <section id="data" className="border-y border-rule bg-sea py-20 sm:py-28">
      <div className="wrap">
        <h2>Five layers in, one answer to check against</h2>
        <p className="prose-col mt-6">
          For every day the network receives the five maps below, shown here for {longDate(day.date)}. It is corrected
          only where a rain gauge reported: about 45 points across the island.
        </p>
        <ul className="mt-10 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {BANDS.map((b, k) => (
            <li key={b.title}>
              <canvas ref={(el) => { refs.current[k] = el; }} width={W} className="w-full" style={{ aspectRatio: ASPECT }} aria-hidden />
              <h3 className="mt-3 text-xl">{b.title}</h3>
              <p className="text-base leading-snug text-muted">{b.source}</p>
              <p className="text-base leading-snug text-muted">{b.key}</p>
              <p className="mt-1 text-base">{b.res}, to branch {b.branch}</p>
            </li>
          ))}
        </ul>
        {failed && <p role="status" className="note mt-4">The layer maps did not load. Reload the page to try again.</p>}
        <ol className="mt-16 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="border-t-2 border-ink pt-3">
              <h3 className="text-xl"><span className="num text-rust">{i + 1}.</span> {title}</h3>
              <p className="mt-2 text-base">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
