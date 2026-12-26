import { useState } from 'react';
import { BLOCKS, EDGES, TOTAL_PARAMS, outShape, type Block } from '@/lib/architecture';

const FACE: Record<number, number> = { 32: 76, 16: 54, 8: 38, 4: 26 };
const depth = (c: number) => (c <= 3 ? c * 5 : 6 + Math.log2(c / 16) * 9);
const FILL: Record<Block['kind'], [string, string, string]> = { // front, top, side
  input: ['#eef3f3', '#ffffff', '#c9d6d9'],
  encoder: ['#8fbfd8', '#c3dde9', '#5e9dbf'],
  fusion: ['#b8552b', '#d98a66', '#8c3d1c'],
  decoder: ['#1f6f9c', '#5e9dbf', '#124d70'],
  output: ['#12303f', '#48626e', '#081a23'],
};
const byId = Object.fromEntries(BLOCKS.map((b) => [b.id, b]));

function Stack({ b, active, onPick }: { b: Block; active: boolean; onPick: () => void }) {
  const s = FACE[b.n], d = depth(b.c), x = b.x - s / 2 - d / 2, y = b.y - s / 2 + d / 4, k = d / 2;
  const [front, top, side] = FILL[b.kind];
  return (
    <g role="button" tabIndex={0} aria-pressed={active} aria-label={`${b.title}, ${outShape(b)}`} className="group cursor-pointer outline-none"
      onClick={onPick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } }}>
      <rect x={b.x - 58} y={b.y - 72} width={116} height={150} fill="transparent" />
      <g stroke={active ? '#b8552b' : '#12303f'} strokeWidth={active ? 3 : 1} strokeLinejoin="round" className="group-focus-visible:[stroke-width:4]">
        <path d={`M${x} ${y}l${d} ${-k}h${s}l${-d} ${k}z`} fill={top} />
        <path d={`M${x + s} ${y}l${d} ${-k}v${s}l${-d} ${k}z`} fill={side} />
        <rect x={x} y={y} width={s} height={s} fill={front} />
      </g>
      <text x={b.x} y={b.y + 64} textAnchor="middle" className="fill-ink text-[17px] font-bold">{b.title}</text>
      <text x={b.x} y={b.y + 83} textAnchor="middle" className="num fill-muted text-[15px]">{outShape(b)}</text>
    </g>
  );
}

function Edge({ from, to }: { from: Block; to: Block }) {
  const x1 = from.x + FACE[from.n] / 2 + depth(from.c) / 2 + 3, x2 = to.x - FACE[to.n] / 2 - depth(to.c) / 2 - 7;
  const mid = (x1 + x2) / 2;
  return <path d={`M${x1} ${from.y}C${mid} ${from.y} ${mid} ${to.y} ${x2} ${to.y}`} className="flow" fill="none" stroke="#12303f" strokeWidth={1.8} markerEnd="url(#tip)" />;
}

export default function Architecture() {
  const [picked, setPicked] = useState('bottleneck');
  const b = byId[picked];
  return (
    <section id="architecture" className="py-20 sm:py-28">
      <div className="wrap">
        <h2>Weather and terrain, read separately</h2>
        <p className="prose-col mt-6">
          Two encoders each study one kind of input. Their summaries are joined at the narrowest point, then a single
          decoder draws the rainfall map. Select any block to see what it does.
        </p>
      </div>
      <div className="mx-auto mt-8 max-w-[82rem] overflow-x-auto px-5 sm:px-8" tabIndex={0} aria-label="Architecture diagram, scrolls sideways on small screens">
        <svg viewBox="0 0 1220 490" className="min-w-[60rem] font-sans" role="group" aria-label="Dual-branch network diagram">
          <defs>
            <marker id="tip" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#12303f" /></marker>
          </defs>
          <text x={17} y={34} className="fill-rain font-serif text-[23px] italic">Branch 1, the weather</text>
          <text x={17} y={284} className="fill-rust font-serif text-[23px] italic">Branch 2, the ground</text>
          <text x={707} y={164} className="fill-ink font-serif text-[23px] italic">Shared decoder</text>
          {EDGES.map(([a, z]) => <Edge key={a + z} from={byId[a]} to={byId[z]} />)}
          {BLOCKS.map((k) => <Stack key={k.id} b={k} active={k.id === picked} onPick={() => setPicked(k.id)} />)}
        </svg>
      </div>
      <div className="wrap mt-6">
        <div aria-live="polite" data-testid="block-detail" className="grid gap-6 border-t-2 border-rust pt-5 md:grid-cols-[2fr_2fr_1fr]">
          <div>
            <h3>{b.kind === 'encoder' ? `Branch ${b.id[1]}, ${b.title.toLowerCase()}` : b.title}</h3>
            <p className="mt-2">{b.about}</p>
          </div>
          <ul className="list-disc pl-5 text-base">{b.ops.map((o) => <li key={o}>{o}</li>)}</ul>
          <dl className="num text-base">
            {b.inShape && <><dt className="text-muted">Input</dt><dd>{b.inShape}</dd></>}
            <dt className="mt-2 text-muted">{b.kind === 'encoder' ? 'Output, before pooling' : 'Output'}</dt><dd>{outShape(b)}</dd>
            <dt className="mt-2 text-muted">Parameters</dt><dd>{b.params.toLocaleString('en-US')}</dd>
          </dl>
        </div>
        <div className="mt-14 grid gap-10 md:grid-cols-2">
          <div>
            <h3>How it learns</h3>
            <p className="mt-3 border-l-2 border-ink pl-4 font-serif text-xl italic">loss = error at gauges + 0.1 × roughness</p>
            <p className="mt-3">
              The error is the squared difference in log rainfall, counted only in cells that hold a gauge. The roughness
              term (total variation) discourages sudden jumps between neighbours, where no gauge can correct the network.
            </p>
          </div>
          <div>
            <h3>What is unusual</h3>
            <p className="mt-3">
              A standard U-Net passes fine detail straight across from encoder to decoder. This one has no such shortcuts:
              everything goes through the 4&nbsp;×&nbsp;4 fusion step, which keeps the two sources separate until they
              meet. It has {TOTAL_PARAMS.toLocaleString('en-US')} trainable parameters.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
