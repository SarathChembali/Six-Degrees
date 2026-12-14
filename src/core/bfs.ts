import type { Graph } from './graph';
import type { EntityId } from './types';

/**
 * Shortest path (fewest edges) from start to end, following edge direction.
 * Neighbours are visited in sorted ID order, so ties always resolve the same way.
 * Returns null when end is unreachable.
 */
export function shortestPath(g: Graph, start: EntityId, end: EntityId): EntityId[] | null {
  if (!g.hasEntity(start) || !g.hasEntity(end)) return null;
  if (start === end) return [start];

  const parent = new Map<EntityId, EntityId>();
  const visited = new Set<EntityId>([start]);
  const queue: EntityId[] = [start];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    for (const next of g.neighbours(current)) {
      if (visited.has(next)) continue;
      visited.add(next);
      parent.set(next, current);
      if (next === end) return rebuild(parent, start, end);
      queue.push(next);
    }
  }
  return null;
}

function rebuild(parent: Map<EntityId, EntityId>, start: EntityId, end: EntityId): EntityId[] {
  const path = [end];
  let node = end;
  while (node !== start) {
    node = parent.get(node)!;
    path.push(node);
  }
  return path.reverse();
}

/** Number of edges on the shortest path, or null if unreachable. */
export function distance(g: Graph, start: EntityId, end: EntityId): number | null {
  const path = shortestPath(g, start, end);
  return path ? path.length - 1 : null;
}

/** One BFS from start: distance to every reachable entity. */
export function distancesFrom(g: Graph, start: EntityId): Map<EntityId, number> {
  const dist = new Map<EntityId, number>();
  if (!g.hasEntity(start)) return dist;
  dist.set(start, 0);
  const queue: EntityId[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    const d = dist.get(current)!;
    for (const next of g.neighbours(current)) {
      if (dist.has(next)) continue;
      dist.set(next, d + 1);
      queue.push(next);
    }
  }
  return dist;
}
