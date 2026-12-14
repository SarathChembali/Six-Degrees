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
