import { distancesFrom } from './bfs';
import type { Graph } from './graph';
import { hashString, mulberry32 } from './random';
import type { Difficulty, Puzzle } from './types';

/**
 * Difficulty is the curated-graph BFS distance (par) between start and end.
 * Par 2 is never used: with hubs like the UK almost any two entities are "X → country → Y",
 * which is too easy to be fun.
 */
export const DIFFICULTY_BANDS: Record<Difficulty, { min: number; max: number }> = {
  easy: { min: 3, max: 3 },
  medium: { min: 4, max: 4 },
  hard: { min: 5, max: 7 },
};

export function difficultyFor(par: number): Difficulty {
  if (par <= DIFFICULTY_BANDS.easy.max) return 'easy';
  if (par <= DIFFICULTY_BANDS.medium.max) return 'medium';
  return 'hard';
}

/**
 * Deterministically picks a start/end pair whose par falls in the difficulty band.
 * Same graph + seed + difficulty → same puzzle. Hubs are never endpoints.
 * Returns null only if the graph has no pair in the band at all.
 */
export function randomPuzzle(g: Graph, seed: number, difficulty: Difficulty): Puzzle | null {
  const band = DIFFICULTY_BANDS[difficulty];
  const rand = mulberry32(seed);
  const candidates = g
    .allEntities()
    .filter((e) => !e.hub)
    .map((e) => e.id)
    .sort();

  // Shuffle starts deterministically, then take the first one with a valid destination.
  const starts = [...candidates];
  for (let i = starts.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [starts[i], starts[j]] = [starts[j]!, starts[i]!];
  }

  for (const startId of starts) {
    const dist = distancesFrom(g, startId);
    const ends = candidates.filter((id) => {
      const d = dist.get(id);
      return d !== undefined && d >= band.min && d <= band.max;
    });
    if (ends.length === 0) continue;
    const endId = ends[Math.floor(rand() * ends.length)]!;
    const par = dist.get(endId)!;
    return {
      id: `endless-${seed}`,
      startId,
      endId,
      par,
      difficulty: difficultyFor(par),
      dataVersion: g.dataVersion,
    };
  }
  return null;
}

/** UTC calendar date as YYYY-MM-DD. */
export function utcDateString(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Weekly rhythm: Mon–Tue easy, Wed–Fri medium, Sat–Sun hard (design doc §5). */
export function difficultyForDate(date: string): Difficulty {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  if (day === 1 || day === 2) return 'easy';
  if (day >= 3 && day <= 5) return 'medium';
  return 'hard';
}

/**
 * Daily puzzle: from the schedule if present, otherwise a seeded pick from the date.
 * Either way, everyone gets the same puzzle for the same UTC date.
 */
export function dailyPuzzle(g: Graph, date: string, schedule: readonly Puzzle[] = []): Puzzle | null {
  const scheduled = schedule.find((p) => p.id === `daily-${date}`);
  if (scheduled) return scheduled;
  const preferred = difficultyForDate(date);
  const order: Difficulty[] = [preferred, 'medium', 'easy', 'hard'];
  for (const difficulty of order) {
    const p = randomPuzzle(g, hashString(date), difficulty);
    if (p) return { ...p, id: `daily-${date}` };
  }
  return null;
}
