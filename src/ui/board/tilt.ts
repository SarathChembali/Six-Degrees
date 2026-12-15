import { hashString } from '../../core/random';

/** A small, stable tilt for something pinned by hand: the same id always leans the same way. */
export function tilt(key: string, maxDeg = 4): number {
  const unit = (hashString(key) % 1000) / 999; // 0…1
  return Math.round((unit * 2 - 1) * maxDeg * 10) / 10;
}
