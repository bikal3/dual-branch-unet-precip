import { RAIN_GRADIENT, RAIN_TICKS, rainPosition } from '@/lib/grid';

export default function RainLegend() {
  return (
    <div className="num w-full max-w-xs text-sm" aria-label="Rainfall colour scale, 0 to 120 mm per day">
      <div className="h-3 border border-ink/30" style={{ background: RAIN_GRADIENT }} />
      <div className="relative mt-1 h-5">
        {RAIN_TICKS.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: `${rainPosition(t) * 100}%` }}>{t}</span>
        ))}
      </div>
      <span className="text-muted">mm per day, log scale</span>
    </div>
  );
}
