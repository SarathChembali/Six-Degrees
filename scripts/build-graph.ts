/** Validates data/ and writes public/graph.json. Fails (exit 1) on any data error. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGraphData } from '../src/core/dataset';
import { loadDataset } from './loadDataset';

const { data, errors, warnings } = buildGraphData(loadDataset());

for (const w of warnings) console.warn(`⚠️  ${w}`);
if (!data) {
  for (const e of errors) console.error(`❌ ${e}`);
  console.error(`\nGraph build failed with ${errors.length} error(s).`);
  process.exit(1);
}

const outDir = resolve(import.meta.dirname, '../public');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'graph.json'), JSON.stringify(data));
console.log(`✅ graph.json: ${data.entities.length} entities, ${data.edges.length} directed edges (v${data.dataVersion})`);
