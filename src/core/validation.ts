import type { Edge, EntityId, Puzzle } from './types';

export type LinkFailure = 'NO_RELATIONSHIP' | 'TOO_BROAD' | 'UNAVAILABLE';

/**
 * What one checker did for one check, for the check log (players never see most of it).
 * Plain data, so it can be printed, stored or copied as JSON.
 */
export interface CheckTrace {
  checker: 'curated' | 'wikidata';
  outcome: 'linked' | 'no_link' | 'too_broad' | 'unavailable';
  ms: number;
  /** Answered from this session's cache, without asking Wikidata again. */
  cached?: boolean;
  /** Why it couldn't answer or refused, in words: "timed out after 8 s", "HTTP 429 (too many requests)". */
  problem?: string;
  /** Every link found, in words, best first; the first one is used. */
  found?: string[];
  /** The query, ready to open and run on query.wikidata.org. */
  queryUrl?: string;
}

export type LinkResult = ({ ok: true; edge: Edge } | { ok: false; reason: LinkFailure }) & { trace?: CheckTrace[] };

export type StepFailure = LinkFailure | 'ALREADY_IN_PATH' | 'UNKNOWN_ENTITY';

export type StepResult = ({ ok: true; edge: Edge } | { ok: false; reason: StepFailure }) & { trace?: CheckTrace[] };

/**
 * Decides whether a direct link from → to exists.
 * Phase 1: curated graph only. Phase 2: curated, then live Wikidata.
 */
export interface LinkChecker {
  check(from: EntityId, to: EntityId): Promise<LinkResult>;
}

/** Only NO_RELATIONSHIP costs a strike; the others are "try again" situations. */
export function isStrike(result: StepResult): boolean {
  return !result.ok && result.reason === 'NO_RELATIONSHIP';
}

/** Synchronous rules checked before any link lookup. Returns null when the guess may proceed. */
export function preCheck(path: readonly EntityId[], candidate: EntityId): StepResult | null {
  if (path.includes(candidate)) return { ok: false, reason: 'ALREADY_IN_PATH' };
  return null;
}

export interface PathValidation {
  valid: boolean;
  edges: Edge[];
  error?: string;
}

/** Full re-check of a finished path: correct ends, no repeats, every link proven. */
export async function validatePath(
  checker: LinkChecker,
  puzzle: Pick<Puzzle, 'startId' | 'endId'>,
  path: readonly EntityId[],
): Promise<PathValidation> {
  if (path.length < 2) return { valid: false, edges: [], error: 'Path is too short' };
  if (path[0] !== puzzle.startId) return { valid: false, edges: [], error: 'Path does not begin at the start' };
  if (path[path.length - 1] !== puzzle.endId) {
    return { valid: false, edges: [], error: 'Path does not reach the destination' };
  }
  if (new Set(path).size !== path.length) return { valid: false, edges: [], error: 'Path repeats an entity' };

  const edges: Edge[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i]!;
    const to = path[i + 1]!;
    const result = await checker.check(from, to);
    if (!result.ok) return { valid: false, edges, error: `No valid link from ${from} to ${to}` };
    edges.push(result.edge);
  }
  return { valid: true, edges };
}
