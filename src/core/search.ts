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

/**
 * Ranking: exact name > exact alias > name prefix > alias prefix > word start > substring.
 * The entity's own name always beats an alias of the same strength, so "United States" finds
 * the United States before Mexico ("United States of Mexico" is one of Mexico's aliases).
 */
function entityScore(entity: Entity, q: string): number {
  const name = normalize(entity.name);
  if (name === q) return 10;
  const aliases = entity.aliases.map(normalize);
  if (aliases.includes(q)) return 9;
  const nameScore = matchScore(name, q);
  const aliasScore = Math.max(0, ...aliases.map((a) => matchScore(a, q)));
  return Math.max(nameScore * 2, aliasScore * 2 - 1);
}

/** Tiny fuzzy search over names and aliases. Ties break by shorter name, then alphabetically. */
export function searchEntities(entities: readonly Entity[], query: string, limit = 8): Entity[] {
  const q = normalize(query);
  if (!q) return [];
  const scored: { entity: Entity; score: number }[] = [];
  for (const entity of entities) {
    const score = entityScore(entity, q);
    if (score > 0) scored.push({ entity, score });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.entity.name.length - b.entity.name.length ||
      a.entity.name.localeCompare(b.entity.name),
  );
  return scored.slice(0, limit).map((s) => s.entity);
}
