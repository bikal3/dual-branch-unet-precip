import { fireEvent, render, screen } from '@testing-library/react';
import Results from '@/components/Results';
import metrics from '@/data/metrics.json';

test('reports the measured scores, including the baselines', () => {
  render(<Results />);
  const { test: t, unseen_gauges: u } = metrics;
  [t.imerg.mae, t.typical.mae, t.model.mae, u.neighbours.mae, u.model.mae].forEach((v) =>
    expect(screen.getAllByText(v.toFixed(2)).length).toBeGreaterThan(0));
});

test('the written verdict agrees with the numbers', () => {
  render(<Results />);
  const gain = 1 - metrics.unseen_gauges.model.mae / metrics.unseen_gauges.neighbours.mae;
  expect(screen.getByTestId('unseen-verdict')).toHaveTextContent(Math.abs(gain) < 0.05 ? /is level with/ : gain > 0 ? /beats/ : /does worse/);
});

test('hovering a dot names the gauge', () => {
  const { container } = render(<Results />);
  fireEvent.pointerEnter(container.querySelector('circle')!.parentElement!);
  expect(screen.getByText(new RegExp(`^${metrics.by_gauge[0].name}: measured`))).toBeInTheDocument();
});
