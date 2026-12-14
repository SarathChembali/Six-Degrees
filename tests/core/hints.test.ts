import { describe, expect, it } from 'vitest';
import { createGame, gameReducer } from '../../src/core/game';
import { nextHint } from '../../src/core/hints';
import { ID, fixtureGraph, fixturePuzzle } from '../fixtures';

const g = fixtureGraph();

describe('nextHint', () => {
  it('points at the next node on a par path', () => {
    const h = nextHint(g, [ID.A], ID.D)!;
    expect(h).toMatchObject({ fromId: ID.A, targetId: ID.E, name: 'Echo', firstLetter: 'E', category: 'person' });
  });

  it('starts from the last curated node when the player is on a live node', () => {
    const h = nextHint(g, [ID.A, ID.B, 'Q424242'], ID.D)!;
    expect(h.fromId).toBe(ID.B);
    expect(h.targetId).toBe(ID.C);
  });

  it('returns null when the destination is unreachable', () => {
    expect(nextHint(g, [ID.A], ID.Z)).toBeNull();
  });
});

describe('hint levels in the game', () => {
  const start = () => gameReducer(createGame(fixturePuzzle()), { type: 'START', now: 0 });

  it('reveals up to 3 levels, each counted for scoring', () => {
    let s = start();
    for (let i = 0; i < 5; i++) s = gameReducer(s, { type: 'HINT' });
    expect(s.hintLevel).toBe(3);
    expect(s.hintsUsed).toBe(3);
  });

  it('resets the level (not the total) when the path changes', () => {
    let s = gameReducer(start(), { type: 'HINT' });
    s = gameReducer(s, { type: 'GUESS', id: ID.B, now: 1 });
    s = gameReducer(s, {
      type: 'GUESS_RESULT',
      id: ID.B,
      result: { ok: true, edge: g.getEdge(ID.A, ID.B)! },
      now: 2,
    });
    expect(s.hintLevel).toBe(0);
    expect(s.hintsUsed).toBe(1);
  });
});
