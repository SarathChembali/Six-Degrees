import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DatasetInput, EntityImage } from '../src/core/types';

const DATA_DIR = resolve(import.meta.dirname, '../data');

function readJson<T>(file: string): T | null {
  const path = resolve(DATA_DIR, file);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

const pairKey = (a: string, b: string) => [a, b].sort().join('|');

/**
 * Merges every data source:
 *   data/imported/dataset.json  (generated from Wikidata by import-wikidata.ts)
 *   data/manual.json            (hand-written; wins over imported for the same entity or pair)
 *   data/imported/images.json   (pictures from Wikimedia Commons, by import-images.ts)
 * minus relationships listed in data/rejected.json, plus data/blocked.json.
 */
export function loadDataset(): DatasetInput {
  const imported = readJson<DatasetInput>('imported/dataset.json') ?? { entities: [], relationships: [] };
  const manual = readJson<DatasetInput>('manual.json') ?? { entities: [], relationships: [] };
  const rejected = new Set(readJson<string[]>('rejected.json') ?? []);
  const blocked = Object.keys(readJson<{ items: Record<string, string> }>('blocked.json')?.items ?? {});

  const entities = new Map<string, DatasetInput['entities'][number]>();
  for (const e of [...imported.entities, ...manual.entities]) entities.set(e.id, { ...entities.get(e.id), ...e });
  const images = readJson<Record<string, EntityImage>>('imported/images.json') ?? {};
  for (const [id, image] of Object.entries(images)) {
    const e = entities.get(id);
    if (e && !e.image) entities.set(id, { ...e, image });
  }

  const manualPairs = new Set(manual.relationships.map((r) => pairKey(r.source, r.target)));
  const relationships = [
    ...imported.relationships.filter((r) => !manualPairs.has(pairKey(r.source, r.target))),
    ...manual.relationships,
  ].filter((r) => !rejected.has(r.id));

  return { entities: [...entities.values()], relationships, blocked };
}
