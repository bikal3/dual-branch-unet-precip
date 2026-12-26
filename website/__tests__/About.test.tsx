import { render, screen } from '@testing-library/react';
import About from '@/components/About';

test('credits contributors', () => {
  render(<About />);
  expect(screen.getByRole('link', { name: /elisabeth tappert/i })).toHaveAttribute('href', 'https://github.com/ETappert');
  expect(screen.getByRole('link', { name: /gabriela de leon/i })).toHaveAttribute('href', 'https://github.com/gabdele');
});
