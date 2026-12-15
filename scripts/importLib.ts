import type { Category, RelationshipInput } from '../src/core/types';
import { ALLOWED_PROPERTY_IDS, explain, explainViaFormerState, type FormerStateRelation } from '../src/core/wikidataRules';

export interface Seed {
  name: string;
  category: Category;
  hint?: string;
  qid?: string;
  hub?: boolean;
  the?: boolean;
}

export interface Fact {
  s: string;
  p: string;
  o: string;
  /**
   * Set when the fact is really about a former state of `s` (Nazi Germany for Germany). The
   * statement is then `former —p→ o` (forward) or `o —p→ former` (reverse).
   */
  via?: { id: string; label: string; relation: FormerStateRelation; direction: 'forward' | 'reverse' };
}

export interface SearchHit {
  id: string;
  label?: string;
  description?: string;
  /** Number of Wikipedia sites linking the item: a good proxy for "the famous one". */
  sitelinks?: number;
}

/**
 * Chooses among items with the seed's name. With a hint, the item whose description mentions the
 * hint's words wins; otherwise the best-known item (most sitelinks), then the first hit.
 * `confident` = false means "a person should check this match".
 */
export function pickBest(seed: Seed, hits: SearchHit[]): { hit: SearchHit | undefined; confident: boolean } {
  if (hits.length === 0) return { hit: undefined, confident: false };
  const links = (h: SearchHit) => h.sitelinks ?? 0;
  if (!seed.hint) {
    const ranked = [...hits].sort((a, b) => links(b) - links(a));
    const [top, second] = ranked;
    const exact = (top!.label ?? '').toLowerCase() === seed.name.toLowerCase();
    const clearWinner = !second || links(top!) >= 3 * links(second);
    return { hit: top, confident: exact && clearWinner };
  }
  const words = seed.hint.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const score = (h: SearchHit) => words.filter((w) => (h.description ?? '').toLowerCase().includes(w)).length;
  const best = [...hits].sort((a, b) => score(b) - score(a) || links(b) - links(a))[0]!;
  return { hit: best, confident: score(best) > 0 };
}

/** One relationship per pair of entities: the highest-priority property wins. */
export function toRelationships(facts: Fact[], names: Map<string, string>): RelationshipInput[] {
  // Direct facts first (in rule order); facts through a former state only when nothing direct links the pair.
  const rank = (f: Fact) => (f.via ? 1000 : 0) + ALLOWED_PROPERTY_IDS.indexOf(f.p);
  const best = new Map<string, Fact>();
  for (const f of facts) {
    const key = [f.s, f.o].sort().join('|');
    const current = best.get(key);
    if (!current || rank(f) < rank(current)) best.set(key, f);
  }
  return [...best.values()]
    .sort((a, b) => `${a.s}${a.p}${a.o}`.localeCompare(`${b.s}${b.p}${b.o}`))
    .map((f) => {
      const sName = names.get(f.s) ?? f.s;
      const oName = names.get(f.o) ?? f.o;
      if (f.via) {
        const [subjectName, objectName] = f.via.direction === 'forward' ? [f.via.label, oName] : [oName, f.via.label];
        const text = explainViaFormerState(
          { property: f.p, direction: 'forward', subjectName, objectName },
          f.via.relation,
          f.via.label,
          sName,
        )!;
        const subject = f.via.direction === 'forward' ? f.via.id : f.o;
        return {
          id: `wd-${f.s}-${f.via.id}-${f.p}-${f.o}`,
          source: f.s,
          target: f.o,
          type: text.type,
          explanation: text.explanation.slice(0, 200),
          reference: `https://www.wikidata.org/wiki/${subject}#${f.p}`,
          bidirectional: true,
          reverseType: text.type,
          reverseExplanation: text.explanation.slice(0, 200),
        };
      }
      const fwd = explain(f.p, 'forward', sName, oName)!;
      const rev = explain(f.p, 'reverse', sName, oName)!;
      return {
        id: `wd-${f.s}-${f.p}-${f.o}`,
        source: f.s,
        target: f.o,
        type: fwd.type,
        explanation: fwd.explanation.slice(0, 200),
        reference: `https://www.wikidata.org/wiki/${f.s}#${f.p}`,
        bidirectional: true,
        reverseType: rev.type,
        reverseExplanation: rev.explanation.slice(0, 200),
      };
    });
}


// ---------- Pictures ----------
// The rules shared with the game (which picture to show, cleaning credits) live in src/core/images.ts.
export { cleanCredit, commonsFileName, IMAGE_PROPERTIES, pickImageFile, type ImageProperty } from '../src/core/images';

/**
 * Fallback pictures: when an item has none of its own, show a closely related item's picture,
 * best relation first. 'edition' is a dated item that is "part of the series" (P179) or an
 * "instance of" (P31) the entity: the latest edition of a contest or ceremony wins,
 * e.g. "Eurovision Song Contest 2025".
 */
export const RELATED_PICTURE_PROPERTIES = [
  'P179', // part of the series
  'edition',
  'P144', // based on (a film → its comic or novel)
  'P1027', // conferred by
  'P8345', // media franchise
  'P170', // creator
  'P57', // director
  'P50', // author
  'P86', // composer
  'P361', // part of (often a catalogue, e.g. "National Film Registry")
  'P279', // subclass of
] as const;

export interface RelatedPicture {
  property: string;
  label: string;
  file: string;
  /** For editions: when it took place (ISO date), so the latest wins. */
  date?: string;
}

export function pickRelatedPicture(options: RelatedPicture[]): RelatedPicture | null {
  const rank = (o: RelatedPicture) => {
    const i = (RELATED_PICTURE_PROPERTIES as readonly string[]).indexOf(o.property);
    return i === -1 ? Infinity : i;
  };
  return (
    [...options]
      .filter((o) => rank(o) !== Infinity)
      .sort((a, b) => rank(a) - rank(b) || (b.date ?? '').localeCompare(a.date ?? ''))[0] ?? null
  );
}
