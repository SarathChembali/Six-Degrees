import type { Edge, Entity, EntityId, GraphData } from './types';

/** In-memory curated graph. Edge lookup is O(1): this is the validity check. */
export class Graph {
  readonly dataVersion: string;
  private readonly entities = new Map<EntityId, Entity>();
  private readonly out = new Map<EntityId, Map<EntityId, Edge>>();
  private readonly blocked: ReadonlySet<EntityId>;

  constructor(data: GraphData) {
    this.dataVersion = data.dataVersion;
    this.blocked = new Set(data.blocked ?? []);
    for (const e of data.entities) this.entities.set(e.id, e);
    for (const edge of data.edges) {
      let targets = this.out.get(edge.from);
      if (!targets) {
        targets = new Map();
        this.out.set(edge.from, targets);
      }
      targets.set(edge.to, edge);
    }
  }

  getEntity(id: EntityId): Entity | undefined {
    return this.entities.get(id);
  }

  hasEntity(id: EntityId): boolean {
    return this.entities.has(id);
  }

  getEdge(from: EntityId, to: EntityId): Edge | undefined {
    return this.out.get(from)?.get(to);
  }

  /** Outgoing neighbours, sorted by ID so traversal order is deterministic. */
  neighbours(id: EntityId): EntityId[] {
    const targets = this.out.get(id);
    return targets ? [...targets.keys()].sort() : [];
  }

  /** Too generic to count as a connection ("human", "Europe", ...). */
  isBlocked(id: EntityId): boolean {
    return this.blocked.has(id);
  }

  allEntities(): Entity[] {
    return [...this.entities.values()];
  }

  get size(): number {
    return this.entities.size;
  }
}
