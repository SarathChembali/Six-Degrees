import { describe, expect, it } from 'vitest';
import {
  cleanCredit,
  commonsFileName,
  pickBest,
  pickImageFile,
  pickRelatedPicture,
  toRelationships,
} from '../scripts/importLib';
import { isValidImage } from '../src/core/dataset';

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

describe('import: pictures', () => {
  const files = { P18: 'Old Trafford.jpg', P154: 'Manchester United FC crest.svg', P41: 'Flag.svg' };

  it('prefers the logo for clubs and companies, the photo for everything else', () => {
    expect(pickImageFile('sports_team', files)).toEqual({ file: 'Manchester United FC crest.svg', kind: 'logo' });
    expect(pickImageFile('person', files)).toEqual({ file: 'Old Trafford.jpg', kind: 'photo' });
    expect(pickImageFile('place', { P41: 'Flag of France.svg' })).toEqual({ file: 'Flag of France.svg', kind: 'flag' });
    expect(pickImageFile('concept', {})).toBeNull();
  });

  it('turns Commons HTML credits into short plain text', () => {
    expect(cleanCredit('<a href="//commons.wikimedia.org/wiki/User:X">Jane&nbsp;Doe</a> &amp; friends')).toBe('Jane Doe & friends');
    expect(cleanCredit(undefined)).toBe('');
    expect(cleanCredit('Unknown author Unknown author')).toBe('Unknown author');
    expect(cleanCredit('x'.repeat(300))).toHaveLength(100);
  });

  it('reads file names from Wikidata image values', () => {
    expect(commonsFileName('http://commons.wikimedia.org/wiki/Special:FilePath/Tour%20Eiffel_Wikimedia.jpg')).toBe(
      'Tour Eiffel Wikimedia.jpg',
    );
  });

  it('accepts only Commons pictures that carry a credit and licence', () => {
    const ok = {
      url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a8/Tour_Eiffel.jpg/330px-Tour_Eiffel.jpg',
      page: 'https://commons.wikimedia.org/wiki/File:Tour_Eiffel.jpg',
      credit: 'Benh LIEU SONG',
      license: 'CC BY-SA 3.0',
      kind: 'photo' as const,
    };
    expect(isValidImage(ok)).toBe(true);
    expect(isValidImage({ ...ok, url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/60/J.jpg/330px-J.jpg' })).toBe(true);
    expect(isValidImage({ ...ok, url: 'https://example.com/a.jpg' })).toBe(false);
    expect(isValidImage({ ...ok, license: '' })).toBe(false);
  });

  it('falls back to the most closely related item: franchise before director, never unlisted relations', () => {
    const director = { property: 'P57', label: 'Christopher Nolan', file: 'Nolan.jpg' };
    const series = { property: 'P179', label: 'The Dark Knight Trilogy', file: 'Trilogy.jpg' };
    expect(pickRelatedPicture([director, series])).toEqual(series);
    expect(pickRelatedPicture([{ property: 'P31', label: 'film', file: 'Film.jpg' }])).toBeNull();
    const registry = { property: 'P361', label: 'National Film Registry', file: 'NFR.svg' };
    const basedOn = { property: 'P144', label: 'Batman', file: 'Batman.png' };
    expect(pickRelatedPicture([registry, basedOn])).toEqual(basedOn);
  });

  it('prefers the latest edition of a contest over looser relations', () => {
    const older = { property: 'edition', label: 'Contest 2019', file: 'A.jpg', date: '2019-05-18T00:00:00Z' };
    const latest = { property: 'edition', label: 'Contest 2025', file: 'B.jpg', date: '2025-05-17T00:00:00Z' };
    const basedOn = { property: 'P144', label: 'Sanremo Music Festival', file: 'C.jpg' };
    expect(pickRelatedPicture([basedOn, older, latest])).toEqual(latest);
  });
});
