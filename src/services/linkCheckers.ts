import type { EntityDirectory } from '../core/directory';
import type { Graph } from '../core/graph';
import type { EntityId } from '../core/types';
import type { Edge } from '../core/types';
import type { CheckTrace, LinkChecker, LinkResult } from '../core/validation';
import { explain, explainViaEdition, explainViaFormerState } from '../core/wikidataRules';
import { linkQuery, WikidataUnavailableError, type WikidataClient, type WikidataLink } from './wikidataClient';

/** Phase 1: instant lookup in the curated graph. */
export class CuratedChecker implements LinkChecker {
  constructor(private readonly graph: Graph) {}

  async check(from: EntityId, to: EntityId): Promise<LinkResult> {
    const edge = this.graph.getEdge(from, to);
    const trace: CheckTrace = { checker: 'curated', outcome: edge ? 'linked' : 'no_link', ms: 0 };
    if (edge) trace.found = [edge.explanation];
    return edge ? { ok: true, edge, trace: [trace] } : { ok: false, reason: 'NO_RELATIONSHIP', trace: [trace] };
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
    const trace: CheckTrace[] = [];
    for (const checker of this.checkers) {
      const result = await checker.check(from, to);
      trace.push(...(result.trace ?? []));
      if (result.ok) return { ...result, trace };
      if (result.reason !== 'NO_RELATIONSHIP') failure = result;
    }
    return { ...failure, trace };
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
    const trace: CheckTrace = { checker: 'wikidata', outcome: 'no_link', ms: 0 };
    if (this.graph.isBlocked(to)) {
      Object.assign(trace, { outcome: 'too_broad', problem: 'on the too-broad list (data/blocked.json); Wikidata not asked' });
      return { ok: false, reason: 'TOO_BROAD', trace: [trace] };
    }
    trace.queryUrl = `https://query.wikidata.org/#${encodeURIComponent(linkQuery(from, to))}`;
    trace.cached = this.client.hasLinks(from, to);
    const started = Date.now();
    let links: WikidataLink[];
    try {
      links = await this.client.findLinks(from, to);
    } catch (e) {
      trace.ms = Date.now() - started;
      if (e instanceof WikidataUnavailableError) {
        Object.assign(trace, { outcome: 'unavailable', problem: e.message });
        return { ok: false, reason: 'UNAVAILABLE', trace: [trace] };
      }
      throw e;
    }
    trace.ms = Date.now() - started;
    const edges = links.map((link) => edgeFromLink(from, to, link, (id) => this.directory.phrase(id)));
    trace.found = edges.map((e, i) => (e ? e.explanation : `${describeLink(links[i]!)} (could not be put into words)`));
    const edge = edges.find((e): e is Edge => !!e);
    if (!edge) return { ok: false, reason: 'NO_RELATIONSHIP', trace: [trace] };
    trace.outcome = 'linked';
    return { ok: true, edge, trace: [trace] };
  }
}

/** A short technical description of a link, for logs: "P710 reverse, via former state Q7318". */
export function describeLink(link: WikidataLink): string {
  const via = link.via;
  const how =
    via?.kind === 'former_state'
      ? `, via former state ${via.label} (${via.id}) standing in for '${via.side}'`
      : via?.kind === 'edition'
        ? `, via edition: ${via.event.label} (${via.event.id}) → ${via.edition.label} (${via.edition.id}) ${via.relation} '${via.side}'`
        : '';
  return `${link.property} ${link.direction}${how}`;
}

/** Turns a link found on Wikidata into the game's edge, with its sentence. null if it can't be put into words. */
export function edgeFromLink(from: EntityId, to: EntityId, link: WikidataLink, phrase: (id: EntityId) => string): Edge | null {
  const via = link.via;
  // The item standing in for one side: a former state, or the edition (or part of one) a fact is about.
  const standIn = via?.kind === 'former_state' ? { id: via.id, label: via.label } : via?.kind === 'edition' ? via.event : null;
  const [a, b] = [via?.side === 'from' && standIn ? standIn.id : from, via?.side === 'to' && standIn ? standIn.id : to];
  const name = (id: EntityId) => (id === standIn?.id && id !== from && id !== to ? standIn.label : phrase(id));
  // The Wikidata statement's subject and object, which may run opposite to the player's move.
  const [subject, object] = link.direction === 'forward' ? [a, b] : [b, a];
  const statement = { property: link.property, direction: link.direction, subjectName: name(subject), objectName: name(object) };
  const sideName = via ? phrase(via.side === 'from' ? from : to) : '';

  let text: { type: string; explanation: string } | null;
  let reference = `https://www.wikidata.org/wiki/${subject}#${link.property}`;
  if (via?.kind === 'former_state') text = explainViaFormerState(statement, via.relation, via.label, sideName);
  else if (via?.kind === 'edition') {
    const eventName = via.statement ? via.event.label : phrase(via.side === 'from' ? to : from);
    const editionName = via.edition.id === via.event.id ? eventName : via.edition.label;
    text = explainViaEdition(via.statement ? statement : null, eventName, editionName, sideName);
    if (!via.statement) reference = `https://www.wikidata.org/wiki/${via.edition.id}#${via.relation}`;
  } else text = explain(link.property, link.direction, statement.subjectName, statement.objectName);
  if (!text) return null;
  return {
    id: `wd:${subject}:${link.property}:${object}${via?.kind === 'edition' ? `:${via.edition.id}` : ''}`,
    from,
    to,
    type: text.type,
    explanation: text.explanation,
    reference,
    source: 'wikidata',
    wikidataProperty: link.property,
  };
}
