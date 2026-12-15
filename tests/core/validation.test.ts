import { describe, expect, it } from 'vitest';
import { isStrike, preCheck, validatePath, type LinkChecker } from '../../src/core/validation';
import { ChainedChecker, CuratedChecker } from '../../src/services/linkCheckers';
import { ID, fixtureGraph, fixturePuzzle } from '../fixtures';

const g = fixtureGraph();
const curated = new CuratedChecker(g);

describe('CuratedChecker (relationship checks)', () => {
  it('accepts an existing edge and returns its explanation', async () => {
    const r = await curated.check(ID.A, ID.B);
    expect(r.ok && r.edge.explanation).toBe(`${ID.A} is linked to ${ID.B}`);
  });

  it('accepts the reverse of a bidirectional edge with reverse wording', async () => {
    const r = await curated.check(ID.B, ID.A);
    expect(r.ok && r.edge.type).toBe('linked_from');
  });

  it('rejects the reverse of a one-way edge', async () => {
    expect(await curated.check(ID.A, ID.F)).toMatchObject({ ok: false, reason: 'NO_RELATIONSHIP' });
  });

  it('rejects unrelated entities', async () => {
    expect(await curated.check(ID.A, ID.D)).toMatchObject({ ok: false, reason: 'NO_RELATIONSHIP' });
  });
});

describe('ChainedChecker', () => {
  const unavailable: LinkChecker = { check: async () => ({ ok: false, reason: 'UNAVAILABLE' }) };
  const always: LinkChecker = {
    check: async (from, to) => ({
      ok: true,
      edge: { id: 'live', from, to, type: 'x', explanation: 'live', source: 'wikidata' },
    }),
  };

  it('uses the first checker that succeeds', async () => {
    const r = await new ChainedChecker([curated, always]).check(ID.A, ID.B);
    expect(r.ok && r.edge.source).toBe('curated');
    const r2 = await new ChainedChecker([curated, always]).check(ID.A, ID.D);
    expect(r2.ok && r2.edge.source).toBe('wikidata');
  });

  it('never turns a network failure into a strike', async () => {
    const r = await new ChainedChecker([curated, unavailable]).check(ID.A, ID.D);
    expect(r).toMatchObject({ ok: false, reason: 'UNAVAILABLE' });
  });
});

describe('preCheck / isStrike', () => {
  it('blocks entities already in the path without a strike', () => {
    const r = preCheck([ID.A, ID.B], ID.A)!;
    expect(r).toEqual({ ok: false, reason: 'ALREADY_IN_PATH' });
    expect(isStrike(r)).toBe(false);
  });
  it('lets new entities through', () => {
    expect(preCheck([ID.A], ID.B)).toBeNull();
  });
  it('only NO_RELATIONSHIP is a strike', () => {
    expect(isStrike({ ok: false, reason: 'NO_RELATIONSHIP' })).toBe(true);
    expect(isStrike({ ok: false, reason: 'TOO_BROAD' })).toBe(false);
    expect(isStrike({ ok: false, reason: 'UNAVAILABLE' })).toBe(false);
  });
});

describe('validatePath', () => {
  const puzzle = fixturePuzzle({ startId: ID.A, endId: ID.D });

  it('accepts a valid path and returns its edges', async () => {
    const r = await validatePath(curated, puzzle, [ID.A, ID.B, ID.C, ID.D]);
    expect(r.valid).toBe(true);
    expect(r.edges).toHaveLength(3);
  });

  it('rejects wrong start or end', async () => {
    expect((await validatePath(curated, puzzle, [ID.B, ID.C, ID.D])).valid).toBe(false);
    expect((await validatePath(curated, puzzle, [ID.A, ID.B, ID.C])).valid).toBe(false);
  });

  it('rejects a broken link mid-path', async () => {
    const r = await validatePath(curated, puzzle, [ID.A, ID.C, ID.D]);
    expect(r.valid).toBe(false);
    expect(r.error).toMatch(/No valid link/);
  });

  it('rejects repeated entities', async () => {
    expect((await validatePath(curated, puzzle, [ID.A, ID.B, ID.A, ID.E, ID.D])).valid).toBe(false);
  });

  it('accepts paths longer than par (no step limit)', async () => {
    const r = await validatePath(curated, fixturePuzzle({ startId: ID.A, endId: ID.C }), [ID.A, ID.E, ID.D, ID.C]);
    expect(r.valid).toBe(true);
    expect(r.edges).toHaveLength(3);
  });
});
