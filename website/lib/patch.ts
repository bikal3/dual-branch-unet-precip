import { CHIP } from './unet';
import { H, W, gradientAt, type DayGrid, type Terrain } from './grid';

export interface Tweaks { rain: number; cloud: number | null; flat: boolean }

/** Build the 5 × 32 × 32 network input. Mirrors station_dataset.encode_inputs. */
export function patchInput(terrain: Terrain, day: DayGrid, row: number, col: number, t: Tweaks): Float32Array {
  const area = CHIP * CHIP, out = new Float32Array(5 * area);
  for (let r = 0; r < CHIP; r++) for (let c = 0; c < CHIP; c++) {
    const k = r * CHIP + c, i = (row + r) * W + col + c;
    const [e, n] = t.flat ? [0, 0] : gradientAt(terrain.elev, row + r, col + c);
    out[k] = Math.log1p(day.imerg[i] * t.rain);
    out[area + k] = t.cloud ?? day.cloud[i];
    out[2 * area + k] = t.flat ? 0 : terrain.elev[i] / 1000;
    out[3 * area + k] = e / 0.2;
    out[4 * area + k] = n / 0.2;
  }
  return out;
}

export const clampPatch = (row: number, col: number) => ({
  row: Math.min(Math.max(Math.round(row), 0), H - CHIP),
  col: Math.min(Math.max(Math.round(col), 0), W - CHIP),
});
