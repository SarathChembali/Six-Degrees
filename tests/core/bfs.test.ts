import { describe, expect, it } from 'vitest';
import { distance, distancesFrom, shortestPath } from '../../src/core/bfs';
import { ID, fixtureGraph } from '../fixtures';

const g = fixtureGraph();

describe('shortestPath', () => {
  it('finds a direct neighbour in one step', () => {
    expect(shortestPath(g, ID.A, ID.B)).toEqual([ID.A, ID.B]);
  });

  it('finds the shortest multi-hop route', () => {
    expect(shortestPath(g, ID.A, ID.D)).toEqual([ID.A, ID.E, ID.D]);
    expect(distance(g, ID.A, ID.C)).toBe(2);
  });

  it('returns a single node when start equals end', () => {
    expect(shortestPath(g, ID.A, ID.A)).toEqual([ID.A]);
    expect(distance(g, ID.A, ID.A)).toBe(0);
  });

  it('returns null for disconnected entities', () => {
    expect(shortestPath(g, ID.A, ID.Z)).toBeNull();
    expect(distance(g, ID.Z, ID.A)).toBeNull();
  });

  it('returns null for unknown entities', () => {
    expect(shortestPath(g, ID.A, 'Q999')).toBeNull();
  });

  it('respects edge direction', () => {
    expect(shortestPath(g, ID.F, ID.A)).toEqual([ID.F, ID.A]);
    expect(shortestPath(g, ID.A, ID.F)).toBeNull();
  });

  it('returns the same path on every call', () => {
    const first = shortestPath(g, ID.B, ID.E);
    for (let i = 0; i < 5; i++) expect(shortestPath(g, ID.B, ID.E)).toEqual(first);
    expect(first).toEqual([ID.B, ID.A, ID.E]);
  });
});

describe('distancesFrom', () => {
  it('computes distances to every reachable entity', () => {
    const d = distancesFrom(g, ID.A);
    expect(d.get(ID.A)).toBe(0);
    expect(d.get(ID.B)).toBe(1);
    expect(d.get(ID.D)).toBe(2);
    expect(d.has(ID.Z)).toBe(false);
    expect(d.has(ID.F)).toBe(false); // F → A is one-way
  });
});
