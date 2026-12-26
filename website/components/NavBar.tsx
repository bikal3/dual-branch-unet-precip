import { useState } from 'react';

const LINKS = [
  { label: 'Problem', href: '#problem' },
  { label: 'Data', href: '#data' },
  { label: 'Architecture', href: '#architecture' },
  { label: 'Results', href: '#results' },
  { label: 'Demo', href: '#demo' },
  { label: 'Run it', href: '#live' },
  { label: 'About', href: '#about' },
];

export default function NavBar() {
  const [open, setOpen] = useState(false);
  return (
    <nav className="sticky top-0 z-50 border-b border-rule bg-paper" aria-label="Main">
      <div className="wrap flex flex-wrap items-center justify-between">
        <a href="#top" className="py-3 font-serif text-xl font-medium">Precipitation Downscaling</a>
        <button className="min-h-[44px] px-2 font-medium lg:hidden" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Menu'}
        </button>
        <ul id="menu" className={`${open ? 'grid' : 'hidden'} w-full grid-cols-2 pb-3 lg:flex lg:w-auto lg:gap-6 lg:pb-0`}>
          {LINKS.map(({ label, href }) => (
            <li key={href}>
              <a href={href} onClick={() => setOpen(false)} className="flex min-h-[44px] items-center hover:text-rust">{label}</a>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
