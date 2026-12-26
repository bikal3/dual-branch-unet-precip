import { useState } from 'react';
import RainMap, { type Hover } from './RainMap';
import RainLegend from './RainLegend';
import { NORTH, RES, WEST, css, rainColor } from '@/lib/grid';
import { DAYS, longDate, shortDate, wettest } from '@/lib/days';

const mm = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)} mm`;

export default function Demo({ basePath }: { basePath: string }) {
  const [index, setIndex] = useState(wettest);
  const [split, setSplit] = useState(50);
  const [gauges, setGauges] = useState(true);
  const [hover, setHover] = useState<Hover | null>(null);
  const day = DAYS[index];

  const rows: [string, string, string?][] = hover
    ? [
        ['Satellite', mm(hover.coarse), css(rainColor(hover.coarse))],
        ['Network', mm(hover.pred), css(rainColor(hover.pred))],
        ['Elevation', `${Math.round(hover.elev).toLocaleString('en-US')} m`],
        ['Position', `${(NORTH - hover.row * RES).toFixed(2)}° N, ${(-(WEST + hover.col * RES)).toFixed(2)}° W`],
      ]
    : [];

  return (
    <section id="demo" className="border-y border-rule bg-sea py-20 sm:py-28">
      <div className="wrap grid gap-10 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div>
          <h2>Compare them yourself</h2>
          <p className="mt-6">
            None of these days were used in training. They are evenly spaced from the wettest to the driest day of the
            test period, not chosen for good results.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Day">
            {DAYS.map((d, i) => (
              <button key={d.date} className="chip py-2" aria-pressed={i === index} onClick={() => { setIndex(i); setHover(null); }}>
                <span className="block font-bold">{shortDate(d.date)}</span>
                <span className="num text-sm">gauges: {mm(d.meanGauge)}</span>
              </button>
            ))}
          </div>
          <label className="mt-6 flex min-h-[44px] items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-rust" checked={gauges} onChange={(e) => setGauges(e.target.checked)} />
            Show rain gauges, filled with the measured rainfall
          </label>
          <div className="mt-4"><RainLegend /></div>
          <div className="mt-6 min-h-[8.5rem] border-t-2 border-ink pt-3" data-testid="readout">
            {hover ? (
              <dl className="num grid grid-cols-[auto_1fr] gap-x-6">
                {rows.map(([k, v, color]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd>{color && <span aria-hidden className="mr-2 inline-block h-3 w-3 border border-ink/40" style={{ background: color }} />}{v}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="text-muted">Point at the island, or tap it, to read values.</p>}
          </div>
        </div>
        <div>
          <div className="mx-auto max-w-[36rem]">
            <div className="flex justify-between font-bold"><span>Satellite, 10 km</span><span>Network, 250 m</span></div>
            <RainMap base={basePath} day={day} gauges={gauges} onHover={setHover} clip={`inset(0 0 0 ${split}%)`}
              label={`Rainfall on ${longDate(day.date)}: satellite on the left of the divider, network prediction on the right.`}>
              <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ink" style={{ left: `${split}%` }} />
            </RainMap>
            <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(+e.target.value)} className="mt-2 h-11 w-full"
              aria-label="Divider between satellite and network" />
          </div>
          <details className="mt-4">
            <summary className="min-h-[44px] cursor-pointer py-2 font-medium">Every gauge on {longDate(day.date)}</summary>
            <div className="max-h-80 overflow-auto">
              <table className="data-table num">
                <thead><tr><th>Gauge</th><th>Measured</th><th>Network</th></tr></thead>
                <tbody>
                  {[...day.gauges].sort((a, b) => b.mm - a.mm).map((g) => (
                    <tr key={g.name + g.row + g.col}><td>{g.name}</td><td>{mm(g.mm)}</td><td>{mm(g.model)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
