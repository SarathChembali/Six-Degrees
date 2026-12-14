import { describe, expect, it } from 'vitest';
import { computeScore } from '../../src/core/scoring';

const base = { par: 3, hintsUsed: 0, strikes: 0, timeMs: 300_000 }; // no time bonus at 5 min

describe('computeScore', () => {
  it('matches the design-doc examples', () => {
    expect(computeScore({ ...base, steps: 3, timeMs: 60_000 }).total).toBe(1160);
    expect(computeScore({ ...base, steps: 4, strikes: 1, timeMs: 120_000 }).total).toBe(920);
  });

  it('follows the path-length table (par 3)', () => {
    const totals = [3, 4, 5, 6, 7, 8, 12].map((steps) => computeScore({ ...base, steps }).total);
    expect(totals).toEqual([1000, 850, 700, 550, 300, 100, 100]);
  });

  it('rewards beating par', () => {
    const s = computeScore({ ...base, steps: 2 });
    expect(s.shortcutBonus).toBe(100);
    expect(s.total).toBe(1100);
    expect(s.rating).toBe('shortcut');
  });

  it('rates par and over-par', () => {
    expect(computeScore({ ...base, steps: 3 }).rating).toBe('par');
    expect(computeScore({ ...base, steps: 4 }).rating).toBe('over');
  });

  it('applies hint and strike penalties', () => {
    const s = computeScore({ ...base, steps: 3, hintsUsed: 2, strikes: 3 });
    expect(s.hintPenalty).toBe(200);
    expect(s.strikePenalty).toBe(150);
    expect(s.total).toBe(650);
  });

  it('time bonus: full at 0 s, zero at and after 300 s', () => {
    expect(computeScore({ ...base, steps: 3, timeMs: 0 }).timeBonus).toBe(200);
    expect(computeScore({ ...base, steps: 3, timeMs: 300_000 }).timeBonus).toBe(0);
    expect(computeScore({ ...base, steps: 3, timeMs: 900_000 }).timeBonus).toBe(0);
  });

  it('never goes below the completion floor', () => {
    const s = computeScore({ ...base, steps: 20, hintsUsed: 10, strikes: 50 });
    expect(s.total).toBe(100);
  });
});
