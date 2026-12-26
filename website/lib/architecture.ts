/** The network as data: drives the diagram, and its parameter counts are tested against PyTorch's total. */
export interface Block {
  id: string; title: string; c: number; n: number; x: number; y: number;
  kind: 'input' | 'encoder' | 'fusion' | 'decoder' | 'output';
  ops: string[]; params: number; about: string; inShape: string;
}

const conv = (a: number, b: number) => 9 * a * b + 9 * b * b + 4 * b; // two 3×3 convs + two batch norms
const up = (a: number, b: number) => 4 * a * b + b;
const shape = (c: number, n: number) => `${c} × ${n} × ${n}`;
const TOP = 135, LOW = 385, MID = 260;

const encoder = (branch: 1 | 2): Block[] => {
  const y = branch === 1 ? TOP : LOW, c0 = branch === 1 ? 2 : 3;
  const what = branch === 1 ? 'rain and cloud' : 'terrain';
  return [
    { id: `b${branch}in`, kind: 'input', title: branch === 1 ? 'Rain + cloud' : 'Terrain', c: c0, n: 32, x: 75, y, inShape: '',
      ops: branch === 1 ? ['IMERG rainfall, log scale', 'GOES-17 cloud fraction'] : ['Elevation', 'Rise to the east', 'Rise to the north'], params: 0,
      about: branch === 1 ? 'What the satellites saw that day. This changes daily.' : 'The shape of the ground. This never changes, but it decides where rain falls.' },
    ...[32, 64, 128].map((c, i): Block => {
      const a = i ? 32 * 2 ** (i - 1) : c0, n = 32 >> i;
      return { id: `b${branch}e${i + 1}`, kind: 'encoder', title: `Encoder ${i + 1}`, c, n, x: 215 + i * 125, y, inShape: shape(a, n),
        ops: [`3×3 convolution, ${a} → ${c}`, `3×3 convolution, ${c} → ${c}`, 'Batch norm and ReLU after each', 'Then 2×2 max pool, halving the size'],
        params: conv(a, c),
        about: [`Finds small local patterns in the ${what} patch.`, `Combines them over a wider area, at half the resolution.`,
          `Summarises the ${what} across most of the patch before the branches meet.`][i] };
    }),
  ];
};

export const BLOCKS: Block[] = [
  ...encoder(1), ...encoder(2),
  { id: 'bottleneck', kind: 'fusion', title: 'Fusion', c: 256, n: 4, x: 625, y: MID, inShape: '128 + 128 channels, 4 × 4', params: conv(256, 256),
    ops: ['Join both branches: 128 + 128 channels', '3×3 convolution, 256 → 256, twice', 'Batch norm and ReLU after each'],
    about: 'The only place weather and terrain meet. Here the network can learn that this much cloud on this kind of slope means rain.' },
  ...[128, 64, 32].map((c, i): Block => ({
    id: `d${i + 1}`, kind: 'decoder', title: `Decoder ${i + 1}`, c, n: 8 << i, x: 765 + i * 125, y: MID, inShape: shape(c * 2, 4 << i),
    ops: [`2×2 transposed convolution, ${c * 2} → ${c}, doubling the size`, `3×3 convolution, ${c} → ${c}, twice`, 'Batch norm and ReLU after each'],
    params: up(c * 2, c) + conv(c, c),
    about: ['Starts rebuilding a map from the fused summary.', 'Adds structure at about 500 m.', 'Returns to the full 250 m grid.'][i],
  })),
  { id: 'out', kind: 'output', title: 'Rainfall', c: 1, n: 32, x: 1150, y: MID, inShape: shape(32, 32), params: 33,
    ops: ['1×1 convolution, 32 → 1', 'Undo the log scale to get millimetres'],
    about: 'One rainfall value for each 250 m cell in the 8 km patch. Overlapping patches are blended to cover the island.' },
];

export const EDGES: [string, string][] = [
  ...[1, 2].flatMap((b): [string, string][] => [[`b${b}in`, `b${b}e1`], [`b${b}e1`, `b${b}e2`], [`b${b}e2`, `b${b}e3`], [`b${b}e3`, 'bottleneck']]),
  ['bottleneck', 'd1'], ['d1', 'd2'], ['d2', 'd3'], ['d3', 'out'],
];

export const TOTAL_PARAMS = BLOCKS.reduce((sum, b) => sum + b.params, 0);
export const outShape = (b: Block) => shape(b.c, b.n);
