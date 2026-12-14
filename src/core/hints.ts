import { shortestPath } from './bfs';
import type { Graph } from './graph';
import type { Category, EntityId } from './types';

export const MAX_HINT_LEVEL = 3;

export interface Hint {
  /** The curated node the hint is computed from (the current node, or the last curated node in the path). */
  fromId: EntityId;
  /** Next node on a par path from `fromId`. */
  targetId: EntityId;
  category: Category;
  firstLetter: string;
  name: string;
}

/**
 * Hints come from the curated graph. If the player is on a live (Wikidata-only) node,
 * the hint starts from the last curated node in their path.
 */
export function nextHint(g: Graph, path: readonly EntityId[], endId: EntityId): Hint | null {
  for (let i = path.length - 1; i >= 0; i--) {
    const fromId = path[i]!;
    if (!g.hasEntity(fromId)) continue;
    const route = shortestPath(g, fromId, endId);
    if (!route || route.length < 2) return null;
    // Prefer a next step that isn't already in the path.
    const targetId = route[1]!;
    if (path.includes(targetId)) return null;
    const target = g.getEntity(targetId)!;
    return { fromId, targetId, category: target.category, firstLetter: target.name.charAt(0).toUpperCase(), name: target.name };
  }
  return null;
}
