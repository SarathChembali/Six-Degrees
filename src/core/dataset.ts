import { Graph } from './graph';
import { distancesFrom } from './bfs';
import { hashString } from './random';
import { CATEGORIES, type DatasetInput, type Edge, type Entity, type EntityImage, type GraphData } from './types';

export const MAX_EXPLANATION_LENGTH = 200;

export interface BuildResult {
  data: GraphData | null; // null when there are errors
  errors: string[];
  warnings: string[];
}

/** Validates hand-written/imported data and expands it into directed edges (design doc §8.4). */
export function buildGraphData(input: DatasetInput): BuildResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const entities: Entity[] = [];
  const ids = new Set<string>();
  for (const e of input.entities) {
    if (ids.has(e.id)) errors.push(`Duplicate entity id: ${e.id}`);
    ids.add(e.id);
    if (!/^Q\d+$/.test(e.id)) errors.push(`Entity id must be a Wikidata ID (Q123): ${e.id}`);
    if (!e.name.trim()) errors.push(`Entity ${e.id} has no name`);
    if (!CATEGORIES.includes(e.category)) errors.push(`Entity ${e.id} has unknown category: ${e.category}`);
    if (e.image && !isValidImage(e.image)) errors.push(`Entity ${e.id} has an image that is not a Wikimedia Commons file with a credit`);
    entities.push({
      id: e.id,
      name: e.name,
      aliases: e.aliases ?? [],
      category: e.category,
      description: e.description,
      ...(e.image ? { image: e.image } : {}),
      hub: e.hub ?? false,
      ...(e.the ? { the: true } : {}),
    });
  }

  const edges: Edge[] = [];
  const relIds = new Set<string>();
  const pairs = new Set<string>();
  const addEdge = (edge: Edge) => {
    const key = `${edge.from}->${edge.to}`;
    if (pairs.has(key)) errors.push(`Directed pair defined twice: ${key} (${edge.id})`);
    pairs.add(key);
    edges.push(edge);
  };

  for (const r of input.relationships) {
    if (relIds.has(r.id)) errors.push(`Duplicate relationship id: ${r.id}`);
    relIds.add(r.id);
    if (!ids.has(r.source)) errors.push(`${r.id}: unknown source entity ${r.source}`);
    if (!ids.has(r.target)) errors.push(`${r.id}: unknown target entity ${r.target}`);
    if (r.source === r.target) errors.push(`${r.id}: self-loop on ${r.source}`);
    if (!r.explanation?.trim()) errors.push(`${r.id}: explanation is empty`);
    if (r.explanation && r.explanation.length > MAX_EXPLANATION_LENGTH) {
      errors.push(`${r.id}: explanation longer than ${MAX_EXPLANATION_LENGTH} characters`);
    }
    if (r.bidirectional && !r.reverseType) errors.push(`${r.id}: bidirectional without reverseType`);

    const shared = r.reference ? { reference: r.reference } : {};
    addEdge({ id: r.id, from: r.source, to: r.target, type: r.type, explanation: r.explanation, source: 'curated', ...shared });
    if (r.bidirectional && r.reverseType) {
      addEdge({
        id: `${r.id}~r`,
        from: r.target,
        to: r.source,
        type: r.reverseType,
        explanation: r.reverseExplanation ?? r.explanation,
        source: 'curated',
        ...shared,
      });
    }
  }

  for (const id of input.blocked ?? []) {
    if (ids.has(id)) errors.push(`Blocked item ${id} is also a curated entity`);
  }

  if (errors.length > 0) return { data: null, errors, warnings };

  const body = { entities, edges, blocked: [...(input.blocked ?? [])].sort() };
  const data: GraphData = { dataVersion: hashString(JSON.stringify(body)).toString(16).padStart(8, '0'), ...body };
  warnings.push(...connectivityWarnings(new Graph(data)));
  return { data, errors, warnings };
}

function connectivityWarnings(g: Graph): string[] {
  const warnings: string[] = [];
  const degree = new Map<string, number>();
  for (const e of g.allEntities()) degree.set(e.id, g.neighbours(e.id).length);
  for (const [id, d] of degree) {
    if (d === 0) warnings.push(`${g.getEntity(id)!.name} (${id}) has no connections`);
  }

  // Largest group of mutually reachable entities (edges are mostly bidirectional, so BFS reach is a good proxy).
  let best = new Set<string>();
  const seen = new Set<string>();
  for (const e of g.allEntities()) {
    if (seen.has(e.id)) continue;
    const reach = new Set(distancesFrom(g, e.id).keys());
    reach.forEach((id) => seen.add(id));
    if (reach.size > best.size) best = reach;
  }
  for (const e of g.allEntities()) {
    if (!best.has(e.id)) warnings.push(`${e.name} (${e.id}) is not in the largest connected component`);
  }
  return warnings;
}

/** Pictures may only come from Wikimedia Commons, and must carry their credit and licence. */
export function isValidImage(image: EntityImage): boolean {
  return (
    /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(image.url) &&
    /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(image.page) &&
    image.credit.trim().length > 0 &&
    image.license.trim().length > 0 &&
    ['photo', 'logo', 'flag'].includes(image.kind) &&
    (image.pictured === undefined || image.pictured.trim().length > 0)
  );
}
