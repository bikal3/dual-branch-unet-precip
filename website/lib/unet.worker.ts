import { forward, parseWeights } from './unet';

let layers: ReturnType<typeof parseWeights> | null = null;

self.onmessage = async ({ data }: MessageEvent<{ url: string; id: number; input: Float32Array }>) => {
  try {
    if (!layers) {
      const res = await fetch(data.url);
      if (!res.ok) throw new Error(`weights: ${res.status}`);
      layers = parseWeights(await res.arrayBuffer());
    }
    const start = performance.now();
    const { output, stages } = forward(layers, data.input);
    self.postMessage({ id: data.id, output, stages, ms: performance.now() - start });
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e) });
  }
};
