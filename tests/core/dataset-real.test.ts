import { describe, expect, it } from 'vitest';
import { distance } from '../../src/core/bfs';
import { buildGraphData } from '../../src/core/dataset';
import { Graph } from '../../src/core/graph';
import { loadDataset } from '../../scripts/loadDataset';

describe('the real dataset', () => {
  const { data, errors } = buildGraphData(loadDataset());

  it('builds without errors', () => {
    expect(errors).toEqual([]);
  });

  it('supports the example puzzle: Ronaldo → Portugal → ESA → Moon (par 3)', () => {
    const g = new Graph(data!);
    expect(distance(g, 'Q11571', 'Q405')).toBe(3);
  });
});

describe('known facts players expect (regression)', () => {
  const g = new Graph(buildGraphData(loadDataset()).data!);
  const FRANCE = 'Q142';
  const WORLD_CUP = 'Q19317';

  it('links France and the FIFA World Cup in both directions', () => {
    expect(g.getEdge(WORLD_CUP, FRANCE)).toBeDefined();
    expect(g.getEdge(FRANCE, WORLD_CUP)).toBeDefined();
  });

  it('links every World Cup winner in the dataset to the World Cup', () => {
    // France, Germany, Italy, Spain, Argentina, United Kingdom (England 1966)
    for (const country of ['Q142', 'Q183', 'Q38', 'Q29', 'Q414', 'Q145']) {
      expect(g.getEdge(WORLD_CUP, country), country).toBeDefined();
    }
  });
});
