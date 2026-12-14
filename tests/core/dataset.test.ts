import { describe, expect, it } from 'vitest';
import { buildGraphData } from '../../src/core/dataset';
import { Graph } from '../../src/core/graph';
import type { DatasetInput } from '../../src/core/types';
import { ID, fixtureInput } from '../fixtures';

const clone = (): DatasetInput => structuredClone(fixtureInput);

describe('buildGraphData', () => {
  it('expands bidirectional relationships with reverse wording', () => {
    const { data } = buildGraphData(clone());
    const g = new Graph(data!);
    expect(g.getEdge(ID.A, ID.B)?.type).toBe('linked_to');
    const reverse = g.getEdge(ID.B, ID.A)!;
    expect(reverse.type).toBe('linked_from');
    expect(reverse.explanation).toBe(`${ID.B} is linked from ${ID.A}`);
    expect(reverse.id).toBe('r1~r');
  });

  it('keeps one-way relationships one-way', () => {
    const g = new Graph(buildGraphData(clone()).data!);
    expect(g.getEdge(ID.F, ID.A)).toBeDefined();
    expect(g.getEdge(ID.A, ID.F)).toBeUndefined();
  });

  it('rejects dangling references', () => {
    const input = clone();
    input.relationships[0]!.target = 'Q404';
    const { data, errors } = buildGraphData(input);
    expect(data).toBeNull();
    expect(errors.join()).toMatch(/unknown target entity Q404/);
  });

  it('rejects duplicate IDs and duplicate pairs', () => {
    const input = clone();
    input.entities.push({ ...input.entities[0]! });
    input.relationships.push({ ...input.relationships[0]!, id: 'r-dup' });
    const { errors } = buildGraphData(input);
    expect(errors.join()).toMatch(/Duplicate entity id/);
    expect(errors.join()).toMatch(/Directed pair defined twice/);
  });

  it('rejects missing explanations, self-loops, bad IDs and missing reverseType', () => {
    const input = clone();
    input.relationships[0]!.explanation = '  ';
    input.relationships[1]!.target = input.relationships[1]!.source;
    input.relationships[2]!.reverseType = undefined;
    input.entities[0]!.id = 'alpha';
    const errors = buildGraphData(input).errors.join('\n');
    expect(errors).toMatch(/explanation is empty/);
    expect(errors).toMatch(/self-loop/);
    expect(errors).toMatch(/bidirectional without reverseType/);
    expect(errors).toMatch(/must be a Wikidata ID/);
  });

  it('warns about disconnected entities', () => {
    const { warnings } = buildGraphData(clone());
    expect(warnings.some((w) => w.includes('Zulu') && w.includes('largest connected component'))).toBe(true);
  });

  it('produces a stable data version', () => {
    expect(buildGraphData(clone()).data!.dataVersion).toBe(buildGraphData(clone()).data!.dataVersion);
  });
});
