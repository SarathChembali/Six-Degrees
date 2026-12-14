import { buildGraphData } from '../src/core/dataset';
import { Graph } from '../src/core/graph';
import type { DatasetInput, EntityInput, Puzzle, RelationshipInput } from '../src/core/types';

/**
 *   A ⇄ B ⇄ C ⇄ D        (bidirectional chain)
 *   A ⇄ E ⇄ D            (shorter route from A to D)
 *   F → A                (one-way)
 *   H (hub) ⇄ B
 *   Z                    (disconnected)
 */
export const ID = { A: 'Q1', B: 'Q2', C: 'Q3', D: 'Q4', E: 'Q5', F: 'Q6', H: 'Q8', Z: 'Q9' } as const;

const entity = (id: string, name: string, hub = false): EntityInput => ({
  id,
  name,
  category: 'person',
  description: `${name} description`,
  hub,
});

const rel = (id: string, source: string, target: string, bidirectional = true): RelationshipInput => ({
  id,
  source,
  target,
  type: 'linked_to',
  explanation: `${source} is linked to ${target}`,
  bidirectional,
  ...(bidirectional ? { reverseType: 'linked_from', reverseExplanation: `${target} is linked from ${source}` } : {}),
});

export const fixtureInput: DatasetInput = {
  entities: [
    entity(ID.A, 'Alpha'),
    entity(ID.B, 'Bravo'),
    entity(ID.C, 'Charlie'),
    entity(ID.D, 'Delta'),
    entity(ID.E, 'Echo'),
    entity(ID.F, 'Foxtrot'),
    entity(ID.H, 'Hub', true),
    entity(ID.Z, 'Zulu'),
  ],
  relationships: [
    rel('r1', ID.A, ID.B),
    rel('r2', ID.B, ID.C),
    rel('r3', ID.C, ID.D),
    rel('r4', ID.A, ID.E),
    rel('r5', ID.E, ID.D),
    rel('r6', ID.F, ID.A, false),
    rel('r7', ID.H, ID.B),
  ],
};

export function fixtureGraph(): Graph {
  const { data, errors } = buildGraphData(fixtureInput);
  if (!data) throw new Error(errors.join('\n'));
  return new Graph(data);
}

export function fixturePuzzle(overrides: Partial<Puzzle> = {}): Puzzle {
  return { id: 'test', startId: ID.A, endId: ID.C, par: 2, difficulty: 'easy', dataVersion: 'x', ...overrides };
}
