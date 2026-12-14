/** Wikidata ID, e.g. "Q11571" (Cristiano Ronaldo). Curated and live entities share this ID space. */
export type EntityId = string;

export const CATEGORIES = [
  'person',
  'place',
  'screen',
  'organization',
  'sports_team',
  'event',
  'concept',
  'mythology',
  'creative_work',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Entity {
  id: EntityId;
  name: string;
  aliases: string[];
  category: Category;
  description: string;
  image?: string;
  /** Hubs (e.g. "United States") are valid steps but never puzzle endpoints. */
  hub: boolean;
  /** Takes "the" in a sentence ("the United Kingdom", "the Moon"). */
  the?: boolean;
}

/** One DIRECTED edge, after bidirectional relationships have been expanded. */
export interface Edge {
  id: string; // "rel-0001", "rel-0001~r" for reverse, "wd:Q1:P54:Q2" for live
  from: EntityId;
  to: EntityId;
  type: string;
  explanation: string;
  reference?: string;
  source: 'curated' | 'wikidata';
  wikidataProperty?: string;
}

/** Hand-written / imported relationship, before expansion into directed edges. */
export interface RelationshipInput {
  id: string;
  source: EntityId;
  target: EntityId;
  type: string;
  explanation: string;
  reference?: string;
  bidirectional: boolean;
  reverseType?: string;
  reverseExplanation?: string;
}

export interface EntityInput {
  id: EntityId;
  name: string;
  aliases?: string[];
  category: Category;
  description: string;
  image?: string;
  hub?: boolean;
  the?: boolean;
}

export interface DatasetInput {
  entities: EntityInput[];
  relationships: RelationshipInput[];
  blocked?: EntityId[];
}

/** The compact file shipped to the browser (public/graph.json). */
export interface GraphData {
  dataVersion: string;
  entities: Entity[];
  edges: Edge[];
  /** Wikidata items too generic to use as a step (data/blocked.json). */
  blocked?: EntityId[];
}

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Puzzle {
  id: string; // "daily-2027-01-15" | "endless-<seed>"
  startId: EntityId;
  endId: EntityId;
  /** Curated-graph BFS distance, fixed when the puzzle is made. */
  par: number;
  difficulty: Difficulty;
  dataVersion: string;
}
