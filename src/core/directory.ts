import type { Graph } from './graph';
import type { Entity, EntityId } from './types';
import { phrase } from './wikidataRules';

/**
 * Every entity the game knows about: the curated graph plus live Wikidata entities
 * the player picked from search. Used for names, descriptions and categories in the UI.
 */
export class EntityDirectory {
  private readonly live = new Map<EntityId, Entity>();

  constructor(private readonly graph: Graph) {}

  get(id: EntityId): Entity | undefined {
    return this.graph.getEntity(id) ?? this.live.get(id);
  }

  name(id: EntityId): string {
    return this.get(id)?.name ?? id;
  }

  /** The name as it reads inside a sentence ("the United Kingdom"). */
  phrase(id: EntityId): string {
    const e = this.get(id);
    return e ? phrase(e) : id;
  }

  /** Remember a live entity. Curated data always wins over live data for the same ID. */
  add(entity: Entity): void {
    if (!this.graph.hasEntity(entity.id)) this.live.set(entity.id, entity);
  }

  isCurated(id: EntityId): boolean {
    return this.graph.hasEntity(id);
  }
}
