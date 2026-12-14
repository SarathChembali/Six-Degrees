import { describe, expect, it } from 'vitest';
import { pickBest, toRelationships } from '../scripts/importLib';

describe('import: pickBest', () => {
  const hits = [
    { id: 'Q1', label: 'Thor', description: '2011 film directed by Kenneth Branagh' },
    { id: 'Q2', label: 'Thor', description: 'Norse god of thunder' },
  ];

  it('without a hint, takes the best-known item; confident only if it clearly wins', () => {
    const ranked = [
      { ...hits[0]!, sitelinks: 60 },
      { ...hits[1]!, sitelinks: 150 },
    ];
    expect(pickBest({ name: 'Thor', category: 'mythology' }, ranked)).toEqual({ hit: ranked[1], confident: false });
    ranked[1]!.sitelinks = 200;
    expect(pickBest({ name: 'Thor', category: 'mythology' }, ranked).confident).toBe(true);
    expect(pickBest({ name: 'Thorr', category: 'mythology' }, ranked).confident).toBe(false);
  });

  it('uses the hint to choose between same-name results', () => {
    expect(pickBest({ name: 'Thor', category: 'mythology', hint: 'Norse god' }, hits).hit?.id).toBe('Q2');
    expect(pickBest({ name: 'Thor', category: 'screen', hint: '2011 film' }, hits).hit?.id).toBe('Q1');
  });

  it('flags a hint that matches nothing', () => {
    expect(pickBest({ name: 'Thor', category: 'mythology', hint: 'Egyptian' }, hits).confident).toBe(false);
  });
});

describe('import: toRelationships', () => {
  const names = new Map([
    ['Q1', 'Hercules'],
    ['Q2', 'Zeus'],
  ]);

  it('keeps one relationship per pair, choosing the higher-priority property', () => {
    const rels = toRelationships(
      [
        { s: 'Q1', p: 'P1441', o: 'Q2' },
        { s: 'Q1', p: 'P22', o: 'Q2' },
        { s: 'Q2', p: 'P40', o: 'Q1' },
      ],
      names,
    );
    expect(rels).toHaveLength(1);
    expect(rels[0]).toMatchObject({
      source: 'Q1',
      target: 'Q2',
      type: 'child_of',
      explanation: "Zeus is Hercules's father.",
      bidirectional: true,
      reverseType: 'father_of',
    });
  });
});
