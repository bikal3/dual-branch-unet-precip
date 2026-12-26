import { fireEvent, render, screen } from '@testing-library/react';
import Architecture from '@/components/Architecture';

test('selecting a block, by mouse or keyboard, shows its details', () => {
  render(<Architecture />);
  const detail = screen.getByTestId('block-detail');
  expect(detail).toHaveTextContent('Fusion');
  fireEvent.click(screen.getByRole('button', { name: /^Decoder 1/ }));
  expect(detail).toHaveTextContent('426,624'); // up 131,200 + convs 295,424
  fireEvent.keyDown(screen.getByRole('button', { name: /^Rainfall/ }), { key: 'Enter' });
  expect(detail).toHaveTextContent('32 → 1');
});
