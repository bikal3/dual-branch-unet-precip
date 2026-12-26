// 2020 totals at two HCDP gauges inside the same 0.1° IMERG cell (155.7–155.6° W, 20.0–20.1° N),
// scaled to 366 days from 361 (Kawainui) and 365 (Kamuela) reporting days.
const PAIR = [
  { name: 'Kawainui', where: 'windward Kohala, 1,258 m', mm: 4356 },
  { name: 'Kamuela', where: 'leeward plain, 877 m', mm: 1068 },
];

export default function Problem() {
  return (
    <section id="problem" className="py-20 sm:py-28">
      <div className="wrap grid gap-12 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2>One satellite pixel, two climates</h2>
          <p className="mt-6">
            Trade winds push moist air up Hawai&#699;i&apos;s volcanoes. It rains out on the windward side and
            arrives dry on the other. The change can happen over a few kilometres.
          </p>
          <p className="mt-4">
            NASA&apos;s IMERG product measures rain everywhere on Earth, but each of its cells is 0.1° wide, about
            10&nbsp;km. Everything inside a cell gets the same number. This project uses terrain and cloud to recover
            the detail at 250&nbsp;m.
          </p>
        </div>
        <figure>
          <div className="border-2 border-ink p-5 sm:p-8">
            <p className="water text-xl">Inside one 10 km IMERG cell, 2020</p>
            {PAIR.map((g) => (
              <div key={g.name} className="mt-6">
                <div className="flex items-baseline justify-between gap-4">
                  <span><strong>{g.name}</strong> <span className="text-muted">{g.where}</span></span>
                  <span className="num font-serif text-3xl">{g.mm.toLocaleString('en-US')}&nbsp;mm</span>
                </div>
                <div className="mt-2 h-4 rounded-r bg-rust" style={{ width: `${(g.mm / PAIR[0].mm) * 100}%` }} />
              </div>
            ))}
          </div>
          <figcaption className="note mt-3">
            Yearly rainfall at two gauges the satellite cannot tell apart. Source: Hawai&#699;i Climate Data Portal.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
