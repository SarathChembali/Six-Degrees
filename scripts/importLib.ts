import type { Category, RelationshipInput } from '../src/core/types';
import { ALLOWED_PROPERTY_IDS, explain } from '../src/core/wikidataRules';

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
  const rank = (p: string) => ALLOWED_PROPERTY_IDS.indexOf(p);
  const best = new Map<string, Fact>();
  for (const f of facts) {
    const key = [f.s, f.o].sort().join('|');
    const current = best.get(key);
    if (!current || rank(f.p) < rank(current.p)) best.set(key, f);
  }
  return [...best.values()]
    .sort((a, b) => `${a.s}${a.p}${a.o}`.localeCompare(`${b.s}${b.p}${b.o}`))
    .map((f) => {
      const sName = names.get(f.s) ?? f.s;
      const oName = names.get(f.o) ?? f.o;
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

