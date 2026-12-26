import { readFileSync } from 'fs';
import { join } from 'path';
import { forward, halfToFloat, parseWeights } from '@/lib/unet';
import parity from './parity.json';

test('decodes float16', () => {
  expect([0x3c00, 0xc000, 0x3555, 0x0001].map(halfToFloat)).toEqual([1, -2, 0.333251953125, 2 ** -24]);
});

test('browser network reproduces PyTorch on a real patch', () => {
  const file = readFileSync(join(__dirname, '../public/data/weights.bin'));
  const layers = parseWeights(Uint8Array.from(file).buffer);
  const { output, stages } = forward(layers, Float32Array.from(parity.input));
  const worst = Math.max(...parity.output.map((v, i) => Math.abs(v - output[i])));
  expect(worst).toBeLessThan(0.01); // log1p(mm); float16 weights account for the rest
  expect(stages.map((s) => `${s.out.c}x${s.out.n}`)).toEqual(
    ['32x32', '64x16', '128x8', '32x32', '64x16', '128x8', '256x4', '128x8', '64x16', '32x32']);
});
