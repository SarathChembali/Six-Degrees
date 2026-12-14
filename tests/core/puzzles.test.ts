import { describe, expect, it } from 'vitest';
import { distance } from '../../src/core/bfs';
import { dailyPuzzle, difficultyForDate, randomPuzzle } from '../../src/core/puzzles';
import { ID, fixtureGraph } from '../fixtures';

const g = fixtureGraph();

describe('randomPuzzle', () => {
  it('is deterministic for the same seed', () => {
    expect(randomPuzzle(g, 123, 'easy')).toEqual(randomPuzzle(g, 123, 'easy'));
  });

  it('respects the difficulty band and stores the real par', () => {
    for (let seed = 0; seed < 50; seed++) {
      const p = randomPuzzle(g, seed, 'easy')!;
      expect(p.par).toBe(2);
      expect(distance(g, p.startId, p.endId)).toBe(p.par);
    }
  });

  it('never uses hubs as endpoints', () => {
    for (let seed = 0; seed < 50; seed++) {
      const p = randomPuzzle(g, seed, 'easy')!;
      expect([p.startId, p.endId]).not.toContain(ID.H);
    }
  });

  it('varies across seeds', () => {
    const pairs = new Set(Array.from({ length: 30 }, (_, s) => {
      const p = randomPuzzle(g, s, 'easy')!;
      return `${p.startId}-${p.endId}`;
    }));
    expect(pairs.size).toBeGreaterThan(1);
  });

  it('returns null when no pair fits the band', () => {
    expect(randomPuzzle(g, 1, 'hard')).toBeNull();
  });
});

describe('dailyPuzzle', () => {
  it('gives the same puzzle for the same date', () => {
    expect(dailyPuzzle(g, '2027-01-15')).toEqual(dailyPuzzle(g, '2027-01-15'));
    expect(dailyPuzzle(g, '2027-01-15')!.id).toBe('daily-2027-01-15');
  });

  it('uses the schedule when it has an entry', () => {
    const scheduled = { id: 'daily-2027-01-15', startId: ID.A, endId: ID.D, par: 2, difficulty: 'easy' as const, dataVersion: 'v' };
    expect(dailyPuzzle(g, '2027-01-15', [scheduled])).toBe(scheduled);
  });

  it('maps weekdays to difficulty', () => {
    expect(difficultyForDate('2027-01-11')).toBe('easy'); // Monday
    expect(difficultyForDate('2027-01-13')).toBe('medium'); // Wednesday
    expect(difficultyForDate('2027-01-16')).toBe('hard'); // Saturday
  });
});
