import { BLOCKS, EDGES, TOTAL_PARAMS } from '@/lib/architecture';
import { LAYERS } from '@/lib/unet';

test('diagram parameter counts add up to the PyTorch total', () => {
  expect(TOTAL_PARAMS).toBe(2_315_553); // sum(p.numel()) in notebooks/dual_branch_unet.ipynb
});

test('the browser network has the same weights, minus the batch-norm scales folded away', () => {
  const browser = LAYERS.reduce((n, [a, b, k]) => n + a * b * k * k + b, 0);
  const batchNormExtra = LAYERS.filter(([, , k]) => k === 3).reduce((n, [, b]) => n + b, 0);
  expect(browser + batchNormExtra).toBe(TOTAL_PARAMS);
});

test('every edge joins two real blocks', () => {
  const ids = new Set(BLOCKS.map((b) => b.id));
  EDGES.flat().forEach((id) => expect(ids).toContain(id));
});
