import { render, screen } from '@testing-library/react';
import Problem from '@/components/Problem';

test('contrasts two gauges inside one satellite cell', () => {
  render(<Problem />);
  expect(screen.getByText('Kawainui')).toBeInTheDocument();
  expect(screen.getByText(/4,356/)).toBeInTheDocument();
  expect(screen.getByText(/1,068/)).toBeInTheDocument();
});
