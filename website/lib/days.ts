import days from '@/data/days.json';
import type { Day } from './grid';

/** Six days from the test period, evenly spaced from wettest to driest by gauge rainfall. */
export const DAYS = days as Day[];
export const wettest = DAYS.reduce((best, d, i) => (d.meanGauge > DAYS[best].meanGauge ? i : best), 0);
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
export const longDate = (d: string) => format(d, { day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = (d: string) => format(d, { day: 'numeric', month: 'short' });
