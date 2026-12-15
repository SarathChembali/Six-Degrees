import type { EntityDirectory } from '../core/directory';
import type { Graph } from '../core/graph';
import type { EntityId } from '../core/types';
import type { LinkChecker, LinkResult } from '../core/validation';
import { explain, explainViaFormerState } from '../core/wikidataRules';
import { WikidataUnavailableError, type WikidataClient } from './wikidataClient';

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
 * The game uses: new ChainedChecker([curated, wikidata]).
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

/**
 * Phase 2: asks Wikidata whether an approved fact links the two items, in either direction.
 * Network trouble → UNAVAILABLE (never a strike). Over-generic items → TOO_BROAD (never a strike).
 */
export class WikidataChecker implements LinkChecker {
  constructor(
    private readonly client: WikidataClient,
    private readonly graph: Graph,
    private readonly directory: EntityDirectory,
  ) {}

  async check(from: EntityId, to: EntityId): Promise<LinkResult> {
    if (this.graph.isBlocked(to)) return { ok: false, reason: 'TOO_BROAD' };
    let links;
    try {
      links = await this.client.findLinks(from, to);
    } catch (e) {
      if (e instanceof WikidataUnavailableError) return { ok: false, reason: 'UNAVAILABLE' };
      throw e;
    }
    const best = links[0];
    if (!best) return { ok: false, reason: 'NO_RELATIONSHIP' };

    // The items the statement is about: a former state stands in for the item it belongs to.
    const via = best.via;
    const [a, b] = [via?.side === 'from' ? via.id : from, via?.side === 'to' ? via.id : to];
    const name = (id: EntityId) => (id === via?.id ? via.label : this.directory.phrase(id));
    // The Wikidata statement's subject and object, which may run opposite to the player's move.
    const [subject, object] = best.direction === 'forward' ? [a, b] : [b, a];
    const statement = { property: best.property, direction: best.direction, subjectName: name(subject), objectName: name(object) };
    const text = via
      ? explainViaFormerState(statement, via.relation, via.label, this.directory.phrase(via.side === 'from' ? from : to))
      : explain(best.property, best.direction, statement.subjectName, statement.objectName);
    if (!text) return { ok: false, reason: 'NO_RELATIONSHIP' };
    return {
      ok: true,
      edge: {
        id: `wd:${subject}:${best.property}:${object}`,
        from,
        to,
        type: text.type,
        explanation: text.explanation,
        reference: `https://www.wikidata.org/wiki/${subject}#${best.property}`,
        source: 'wikidata',
        wikidataProperty: best.property,
      },
    };
  }
}
