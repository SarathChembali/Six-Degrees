import type { Entity } from './types';

/** Normalise for matching: lowercase, strip accents and punctuation. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 3 = prefix, 2 = word start, 1 = substring, 0 = no match. */
function matchScore(candidate: string, query: string): number {
  if (candidate.startsWith(query)) return 3;
  if (candidate.split(' ').some((word) => word.startsWith(query))) return 2;
  if (candidate.includes(query)) return 1;
  return 0;
}

/** Tiny fuzzy search over names and aliases. Ties break alphabetically for stable results. */
export function searchEntities(entities: readonly Entity[], query: string, limit = 8): Entity[] {
  const q = normalize(query);
  if (!q) return [];
  const scored: { entity: Entity; score: number }[] = [];
  for (const entity of entities) {
    const best = Math.max(...[entity.name, ...entity.aliases].map((n) => matchScore(normalize(n), q)));
    if (best > 0) scored.push({ entity, score: best });
  }
  scored.sort((a, b) => b.score - a.score || a.entity.name.localeCompare(b.entity.name));
  return scored.slice(0, limit).map((s) => s.entity);
}
