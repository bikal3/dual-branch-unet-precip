// On its own because Jest cannot parse import.meta; tests mock this file.
export const createWorker = () => new Worker(new URL('./unet.worker.ts', import.meta.url));
