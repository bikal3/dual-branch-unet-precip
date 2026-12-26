import { fireEvent, render, screen } from '@testing-library/react';
import Demo from '@/components/Demo';
import { DAYS, longDate } from '@/lib/days';
import { coarseAt, decodeMm, lonLatToCell } from '@/lib/grid';

test('choosing a day updates the map and the gauge table', () => {
  render(<Demo basePath="" />);
  const days = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
  expect(days).toHaveLength(DAYS.length);
  fireEvent.click(days[0]);
  expect(days[0]).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('img', { name: new RegExp(longDate(DAYS[0].date)) })).toBeInTheDocument();
  expect(screen.getAllByRole('row')).toHaveLength(DAYS[0].gauges.length + 1);
});

test('the divider moves', () => {
  render(<Demo basePath="" />);
  const slider = screen.getByRole('slider', { name: /divider/i });
  fireEvent.change(slider, { target: { value: '80' } });
  expect(slider).toHaveValue('80');
});

test('every demo day is in the test period', () => {
  DAYS.forEach((d) => expect(d.date >= '2021-04-01' && d.date <= '2021-06-30').toBe(true));
});

test('grid lookups', () => {
  expect(decodeMm(0)).toBe(0);
  expect(decodeMm(255)).toBeCloseTo(400);
  const day = { ...DAYS[0], coarse: { west: -156.1, north: 20.3, mm: [[1, 2], [3, 4]] } };
  const { row, col } = lonLatToCell(-155.95, 20.15); // second row, second column of cells
  expect(coarseAt(day, Math.floor(row), Math.floor(col))).toBe(4);
});
