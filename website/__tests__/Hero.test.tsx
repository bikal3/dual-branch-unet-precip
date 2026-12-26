import { render, screen } from '@testing-library/react';
import Hero from '@/components/Hero';

test('names the project and links to its repository', () => {
  render(<Hero basePath="" />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/satellite rain over hawai/i);
  expect(screen.getByRole('link', { name: /github/i })).toHaveAttribute('href', 'https://github.com/bikal3/dual-branch-unet-precip');
  expect(screen.getByRole('link', { name: /run the model/i })).toHaveAttribute('href', '#live');
});
