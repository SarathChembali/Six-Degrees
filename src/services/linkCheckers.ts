import type { Graph } from '../core/graph';
import type { EntityId } from '../core/types';
import type { LinkChecker, LinkResult } from '../core/validation';

/** Phase 1: instant lookup in the curated graph. */
export class CuratedChecker implements LinkChecker {
  constructor(private readonly graph: Graph) {}

  async check(from: EntityId, to: EntityId): Promise<LinkResult> {
    const edge = this.graph.getEdge(from, to);
    return edge ? { ok: true, edge } : { ok: false, reason: 'NO_RELATIONSHIP' };
  }
}

/**
 * Tries checkers in order; the first success wins. If none succeed, reports the most
 * "forgiving" failure, so a network problem is never turned into a strike.
 * Phase 2 will use: new ChainedChecker([curated, wikidata]).
 */
export class ChainedChecker implements LinkChecker {
  constructor(private readonly checkers: readonly LinkChecker[]) {}

  async check(from: EntityId, to: EntityId): Promise<LinkResult> {
    let failure: LinkResult = { ok: false, reason: 'NO_RELATIONSHIP' };
    for (const checker of this.checkers) {
      const result = await checker.check(from, to);
      if (result.ok) return result;
      if (result.reason !== 'NO_RELATIONSHIP') failure = result;
    }
    return failure;
  }
}
