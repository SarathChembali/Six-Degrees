import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DatasetInput } from '../src/core/types';

const DATA_DIR = resolve(import.meta.dirname, '../data');

function readJson<T>(file: string): T | null {
  const path = resolve(DATA_DIR, file);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

/** Merges every data source: imported (Wikidata, Phase 2) + manual, minus rejected relationships. */
export function loadDataset(): DatasetInput {
  const sources = [readJson<DatasetInput>('imported/dataset.json'), readJson<DatasetInput>('manual.json')].filter(
    (d): d is DatasetInput => d !== null,
  );
  const rejected = new Set(readJson<string[]>('rejected.json') ?? []);

  const entities = new Map<string, DatasetInput['entities'][number]>();
  for (const s of sources) for (const e of s.entities) entities.set(e.id, { ...entities.get(e.id), ...e });

  return {
    entities: [...entities.values()],
    relationships: sources.flatMap((s) => s.relationships).filter((r) => !rejected.has(r.id)),
  };
}
