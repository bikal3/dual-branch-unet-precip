import { fireEvent, render, screen } from '@testing-library/react';
import Home from '@/pages/index';
import NavBar from '@/components/NavBar';

jest.mock('@/lib/createWorker', () => ({ createWorker: jest.fn() }));

test('every menu link leads to a section on the page', () => {
  const { container } = render(<Home basePath="" />);
  const links = screen.getByRole('navigation').querySelectorAll('a');
  expect(links.length).toBeGreaterThan(6);
  links.forEach((a) => expect(container.querySelector(a.getAttribute('href')!)).not.toBeNull());
});

test('the mobile menu opens and closes', () => {
  render(<NavBar />);
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('link', { name: 'Results' }));
  expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
});
