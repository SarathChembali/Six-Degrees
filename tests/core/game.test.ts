import { describe, expect, it } from 'vitest';
import { createGame, gameReducer, type GameAction, type GameState } from '../../src/core/game';
import type { Edge } from '../../src/core/types';
import type { StepResult } from '../../src/core/validation';
import { ID, fixturePuzzle } from '../fixtures';

const edge = (from: string, to: string): Edge => ({ id: `${from}-${to}`, from, to, type: 't', explanation: 'e', source: 'curated' });
const ok = (from: string, to: string): StepResult => ({ ok: true, edge: edge(from, to) });
const no: StepResult = { ok: false, reason: 'NO_RELATIONSHIP' };

const run = (state: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, state);
const guess = (id: string, result: StepResult, now = 1000): GameAction[] => [
  { type: 'GUESS', id, now },
  { type: 'GUESS_RESULT', id, result, now },
];

describe('gameReducer', () => {
  const puzzle = fixturePuzzle({ startId: ID.A, endId: ID.C });
  const started = () => run(createGame(puzzle, 5), { type: 'START', now: 0 });

  it('starts in ready and moves to playing', () => {
    expect(createGame(puzzle).status).toBe('ready');
    expect(started().status).toBe('playing');
    expect(started().startedAt).toBe(0);
  });

  it('goes playing → checking → playing on a valid guess', () => {
    const checking = run(started(), { type: 'GUESS', id: ID.B, now: 1 });
    expect(checking.status).toBe('checking');
    expect(checking.pendingGuess).toBe(ID.B);
    const after = gameReducer(checking, { type: 'GUESS_RESULT', id: ID.B, result: ok(ID.A, ID.B), now: 2 });
    expect(after.status).toBe('playing');
    expect(after.path).toEqual([ID.A, ID.B]);
    expect(after.edges).toHaveLength(1);
  });

  it('counts a strike for an invalid guess and makes no progress', () => {
    const s = run(started(), ...guess(ID.D, no));
    expect(s.strikes).toBe(1);
    expect(s.path).toEqual([ID.A]);
    expect(s.lastFeedback?.result).toEqual(no);
  });

  it('does not strike for TOO_BROAD or UNAVAILABLE', () => {
    const s = run(
      started(),
      ...guess(ID.D, { ok: false, reason: 'TOO_BROAD' }),
      ...guess(ID.D, { ok: false, reason: 'UNAVAILABLE' }),
    );
    expect(s.strikes).toBe(0);
  });

  it('blocks repeats without a strike', () => {
    const s = run(started(), { type: 'GUESS', id: ID.A, now: 1 });
    expect(s.status).toBe('playing');
    expect(s.strikes).toBe(0);
    expect(s.lastFeedback?.result).toEqual({ ok: false, reason: 'ALREADY_IN_PATH' });
  });

  it('fails on the 5th strike in daily mode', () => {
    let s = started();
    for (let i = 0; i < 4; i++) s = run(s, ...guess(ID.D, no));
    expect(s.status).toBe('playing');
    s = run(s, ...guess(ID.D, no, 5000));
    expect(s.status).toBe('failed');
    expect(s.finishedAt).toBe(5000);
  });

  it('never fails on strikes in endless mode', () => {
    let s = run(createGame(puzzle), { type: 'START', now: 0 });
    for (let i = 0; i < 20; i++) s = run(s, ...guess(ID.D, no));
    expect(s.status).toBe('playing');
    expect(s.strikes).toBe(20);
  });

  it('completes when the destination is reached', () => {
    const s = run(started(), ...guess(ID.B, ok(ID.A, ID.B)), ...guess(ID.C, ok(ID.B, ID.C), 9000));
    expect(s.status).toBe('completed');
    expect(s.finishedAt).toBe(9000);
    expect(s.path).toEqual([ID.A, ID.B, ID.C]);
  });

  it('undo removes the last node but never the start', () => {
    let s = run(started(), ...guess(ID.B, ok(ID.A, ID.B)), { type: 'UNDO' });
    expect(s.path).toEqual([ID.A]);
    expect(s.edges).toEqual([]);
    s = gameReducer(s, { type: 'UNDO' });
    expect(s.path).toEqual([ID.A]);
  });

  it('ignores a stale result after undo during a check', () => {
    const s = run(
      started(),
      { type: 'GUESS', id: ID.B, now: 1 },
      { type: 'UNDO' },
      { type: 'GUESS_RESULT', id: ID.B, result: ok(ID.A, ID.B), now: 2 },
    );
    expect(s.path).toEqual([ID.A]);
    expect(s.status).toBe('playing');
  });

  it('ignores actions after completion', () => {
    const done = run(started(), ...guess(ID.B, ok(ID.A, ID.B)), ...guess(ID.C, ok(ID.B, ID.C)));
    expect(run(done, { type: 'UNDO' }, ...guess(ID.D, no), { type: 'GIVE_UP', now: 1 })).toBe(done);
  });

  it('give up ends the game as failed', () => {
    expect(run(started(), { type: 'GIVE_UP', now: 3 }).status).toBe('failed');
  });

  it('the first guess starts the clock if START was skipped', () => {
    const s = run(createGame(puzzle), { type: 'GUESS', id: ID.B, now: 42 });
    expect(s.startedAt).toBe(42);
    expect(s.status).toBe('checking');
  });
});
