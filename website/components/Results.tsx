import { useState } from 'react';
import metrics from '@/data/metrics.json';

const { test, unseen_gauges: unseen, by_gauge, by_amount, history } = metrics;
const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);
const RAIN = '#1f6f9c', RUST = '#b8552b', GREY = '#8a9ea6', RULE = '#bccfd4';

function Bars({ title, unit, rows, digits = 2 }: { title: string; unit: string; digits?: number; rows: { name: string; value: number; model?: boolean }[] }) {
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <figure>
      <figcaption><h3>{title}</h3><p className="note">{unit}</p></figcaption>
      <ul className="mt-4 space-y-4">
        {rows.map((r) => (
          <li key={r.name}>
            <span className={r.model ? 'font-bold' : ''}>{r.name}</span>
            <span className="mt-1 flex items-center gap-3">
              <span className="h-5 min-w-[2px] rounded-r" style={{ width: `${Math.max(r.value / max, 0) * 80}%`, background: r.model ? RAIN : GREY }} />
              <span className="num">{r.value.toFixed(digits)}</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

type GaugeRow = (typeof by_gauge)[number];
const AXIS = 20, S = 300;
// Rounded: the last float digits differ between Node and browsers, which breaks hydration.
const pos = (v: number) => Math.round((Math.log1p(v) / Math.log1p(AXIS)) * S * 10) / 10;

function Scatter({ title, note, k, color }: { title: string; note: string; k: 'imerg' | 'model'; color: string }) {
  const [hit, setHit] = useState<GaugeRow | null>(null);
  return (
    <figure>
      <h3>{title}</h3>
      <p className="note">{note}</p>
      <svg viewBox="-34 -8 346 352" className="num mt-3 w-full max-w-md text-[13px]" role="img" aria-label={`${title}: estimated against measured rainfall at ${by_gauge.length} gauges`}>
        {[0, 1, 2, 5, 10, 20].map((t) => (
          <g key={t}>
            <path d={`M0 ${S - pos(t)}H${S}M${pos(t)} 0V${S}`} stroke={RULE} />
            <text x={-7} y={S - pos(t) + 4} textAnchor="end" className="fill-muted">{t}</text>
            <text x={pos(t)} y={S + 17} textAnchor="middle" className="fill-muted">{t}</text>
          </g>
        ))}
        <path d={`M0 ${S}L${S} 0`} stroke="#48626e" strokeWidth={1.5} strokeDasharray="6 4" />
        <text x={S / 2} y={S + 37} textAnchor="middle" className="fill-ink">Measured, mm per day</text>
        <text x={6} y={14} className="fill-ink">Estimated, mm per day</text>
        {by_gauge.map((g) => (
          <g key={g.name + g.obs} onPointerEnter={() => setHit(g)} onPointerLeave={() => setHit(null)}>
            <circle cx={pos(g.obs)} cy={S - pos(g[k])} r={11} fill="transparent" />
            <circle cx={pos(g.obs)} cy={S - pos(g[k])} r={hit === g ? 7 : 4.5} fill={color} stroke="#eef3f3" strokeWidth={1.5} />
          </g>
        ))}
      </svg>
      <p className="num note min-h-[1.75rem]">{hit ? `${hit.name}: measured ${f1(hit.obs)} mm, estimated ${f1(hit[k])} mm` : 'Point at a dot to see the gauge.'}</p>
    </figure>
  );
}

function LossCurve() {
  const [at, setAt] = useState<number | null>(null);
  const w = 520, h = 220, top = Math.ceil(Math.max(...history.flatMap((e) => [e.train, e.val])) * 2) / 2, low = 0.5;
  const x = (i: number) => (i / (history.length - 1)) * w, y = (v: number) => h - ((v - low) / (top - low)) * h;
  const best = history.reduce((b, e, i) => (e.val < history[b].val ? i : b), 0);
  const path = (k: 'train' | 'val') => history.map((e, i) => `${i ? 'L' : 'M'}${x(i)} ${y(e[k])}`).join('');
  const shown = history[at ?? best];
  return (
    <figure>
      <h3>Training</h3>
      <p className="note">Squared error in log rainfall at the gauges, by pass over the data</p>
      <div className="mt-3 flex gap-6 text-base">
        {([['Training, 2020', RAIN], ['Validation, Jan to Mar 2021', RUST]] as const).map(([name, c]) => (
          <span key={name} className="flex items-center gap-2"><span aria-hidden className="h-0.5 w-6" style={{ background: c }} />{name}</span>
        ))}
      </div>
      <svg viewBox={`-36 -10 ${w + 50} ${h + 44}`} className="num mt-2 w-full text-[13px]" role="img" aria-label="Loss by epoch for training and validation"
        onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * (w + 50) - 36;
          setAt(Math.min(Math.max(Math.round((px / w) * (history.length - 1)), 0), history.length - 1));
        }}>
        {Array.from({ length: (top - low) * 2 + 1 }, (_, i) => low + i / 2).map((t) => (
          <g key={t}><path d={`M0 ${y(t)}H${w}`} stroke={RULE} /><text x={-8} y={y(t) + 4} textAnchor="end" className="fill-muted">{t.toFixed(1)}</text></g>
        ))}
        {history.map((e, i) => <text key={e.epoch} x={x(i)} y={h + 18} textAnchor="middle" className="fill-muted">{e.epoch}</text>)}
        <path d={`M${x(at ?? best)} 0V${h}`} stroke="#48626e" />
        <path d={path('train')} fill="none" stroke={RAIN} strokeWidth={2} strokeLinejoin="round" />
        <path d={path('val')} fill="none" stroke={RUST} strokeWidth={2} strokeLinejoin="round" />
        <circle cx={x(at ?? best)} cy={y(shown.train)} r={4.5} fill={RAIN} stroke="#eef3f3" strokeWidth={2} />
        <circle cx={x(at ?? best)} cy={y(shown.val)} r={4.5} fill={RUST} stroke="#eef3f3" strokeWidth={2} />
      </svg>
      <p className="num note">Epoch {shown.epoch}: training {f2(shown.train)}, validation {f2(shown.val)}{shown === history[best] && ', the version kept'}</p>
    </figure>
  );
}

export default function Results() {
  const storm = by_amount[by_amount.length - 1];
  const better = Math.round((1 - test.model.mae / test.imerg.mae) * 100);
  const gain = 1 - unseen.model.mae / unseen.neighbours.mae; // under 5% either way is a tie, not a win
  return (
    <section id="results" className="border-t border-rule py-20 sm:py-28">
      <div className="wrap">
        <h2>It knows where rain falls, less so when</h2>
        <p className="prose-col mt-6">
          Tested on {test.model.n.toLocaleString('en-US')} gauge readings from April to June 2021, none used in training.
          The network&apos;s average error is {better}% lower than the satellite&apos;s. But simply knowing each
          gauge&apos;s typical day does just as well, so most of the skill is in the map, not the forecast of any one day.
        </p>

        <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-20">
          <Bars title="At gauges it trained on" unit="Average error in mm per day, lower is better" rows={[
            { name: 'Satellite (IMERG)', value: test.imerg.mae },
            { name: 'Typical day at that gauge', value: test.typical.mae },
            { name: 'This network', value: test.model.mae, model: true },
          ]} />
          <Bars title="At gauges it never saw" unit={`Average error in mm per day, ${unseen.folds}-fold test with whole gauges held out`} rows={[
            { name: 'Satellite (IMERG)', value: test.imerg.mae },
            { name: 'Typical day at nearby gauges', value: unseen.neighbours.mae },
            { name: 'This network', value: unseen.model.mae, model: true },
          ]} />
        </div>
        <p className="prose-col mt-8" data-testid="unseen-verdict">
          The second test matters most, because the point of a 250&nbsp;m map is to fill in places without a gauge.{' '}
          {Math.abs(gain) < 0.05
            ? 'There the network is level with simply averaging the typical days of nearby gauges, and well ahead of the satellite.'
            : gain > 0
              ? 'There the network beats averaging the typical days of nearby gauges.'
              : 'There the network does worse than averaging the typical days of nearby gauges.'}
        </p>

        <h3 className="mt-20 text-3xl">Average rainfall, gauge by gauge</h3>
        <p className="prose-col mt-3">
          Each dot is one gauge over the test period, days the network never saw at gauges it trained on. On the dashed line, estimate and measurement agree. The satellite
          shows almost no relationship (correlation {f2(test.imerg.place_r).replace('-', '−')}); the network recovers the wet and dry sides
          of the island ({f2(test.model.place_r)}).
        </p>
        <div className="mt-8 grid gap-12 md:grid-cols-2">
          <Scatter title="Satellite" note="IMERG, 10 km" k="imerg" color={GREY} />
          <Scatter title="This network" note="250 m" k="model" color={RAIN} />
        </div>

        <div className="mt-20 grid gap-14 lg:grid-cols-2 lg:gap-20">
          <div>
            <h3>Where it falls short</h3>
            <ul className="mt-4 space-y-4">
              <li className="border-l-2 border-rust pl-4"><strong>Heavy rain.</strong> When gauges measured over {storm.lo}&nbsp;mm
                (average {f1(storm.obs)}&nbsp;mm), it estimated {f1(storm.model)}&nbsp;mm. Do not use it for floods.</li>
              <li className="border-l-2 border-rust pl-4"><strong>Day-to-day changes.</strong> At a typical gauge, the correlation
                between estimated and measured days is {f2(test.model.day_r)}. The satellite manages {f2(test.imerg.day_r)}, so there is little daily signal to work from.</li>
              <li className="border-l-2 border-rust pl-4"><strong>A low bias.</strong> On average it is {f1(Math.abs(test.model.bias))}&nbsp;mm per day too dry.</li>
            </ul>
            <table className="data-table num mt-8">
              <thead><tr><th>Measured</th><th>Readings</th><th>Average</th><th>Satellite</th><th>Network</th></tr></thead>
              <tbody>
                {by_amount.map((b) => (
                  <tr key={b.lo}><td>{b.hi ? `${b.lo} to ${b.hi} mm` : `over ${b.lo} mm`}</td><td>{b.n.toLocaleString('en-US')}</td>
                    <td>{f1(b.obs)}</td><td>{f1(b.imerg)}</td><td>{f1(b.model)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <LossCurve />
        </div>

        <details className="mt-16 border-y border-rule py-3">
          <summary className="min-h-[44px] cursor-pointer py-2 font-serif text-xl">What changed from the first version</summary>
          <div className="prose-col pb-4">
            <p>An earlier version of this page reported a test loss of 0.033. That score was misleading, and the data pipeline was rebuilt:</p>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>Rainfall was rescaled inside every patch, so a lone gauge became 0 whatever it measured. That was 89% of test patches. Rain now stays in millimetres.</li>
              <li>Gauges and satellite inputs sat on different grids and were 3 to 8&nbsp;km apart. They now share one.</li>
              <li>The cloud layer was blank because its map projection was missing. It now carries real data.</li>
              <li>The gauge was always at the centre of the patch, which the network learned as a shortcut. Its position is now random.</li>
            </ul>
            <p className="mt-3">The two losses use different units and cannot be compared.</p>
          </div>
        </details>
      </div>
    </section>
  );
}
