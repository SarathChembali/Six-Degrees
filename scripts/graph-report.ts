/** Prints dataset health: degree distribution, best-connected entities, and how many puzzles each difficulty has. */
import { distancesFrom } from '../src/core/bfs';
import { buildGraphData } from '../src/core/dataset';
import { Graph } from '../src/core/graph';
import { DIFFICULTY_BANDS } from '../src/core/puzzles';
import type { Difficulty } from '../src/core/types';
import { loadDataset } from './loadDataset';

const { data, errors } = buildGraphData(loadDataset());
if (!data) {
  console.error(errors.join('\n'));
  process.exit(1);
}
const g = new Graph(data);
const entities = g.allEntities();

const byDegree = entities
  .map((e) => ({ name: e.name, degree: g.neighbours(e.id).length, hub: e.hub }))
  .sort((a, b) => b.degree - a.degree);

console.log(`Entities: ${entities.length}   Directed edges: ${data.edges.length}\n`);
console.log('Most connected:');
for (const e of byDegree.slice(0, 10)) console.log(`  ${String(e.degree).padStart(3)}  ${e.name}${e.hub ? ' (hub)' : ''}`);
console.log('\nLeast connected:');
for (const e of byDegree.slice(-8)) console.log(`  ${String(e.degree).padStart(3)}  ${e.name}`);

const counts: Record<string, number> = { tooClose: 0, easy: 0, medium: 0, hard: 0, tooFar: 0 };
const endpoints = entities.filter((e) => !e.hub);
for (const a of endpoints) {
  const dist = distancesFrom(g, a.id);
  for (const b of endpoints) {
    const d = dist.get(b.id);
    if (a.id === b.id || d === undefined) continue;
    const band = (Object.keys(DIFFICULTY_BANDS) as Difficulty[]).find(
      (k) => d >= DIFFICULTY_BANDS[k].min && d <= DIFFICULTY_BANDS[k].max,
    );
    if (band) counts[band]!++;
    else if (d < DIFFICULTY_BANDS.easy.min) counts.tooClose!++;
    else counts.tooFar!++;
  }
}
const label = (k: Difficulty) => {
  const { min, max } = DIFFICULTY_BANDS[k];
  return `${k} (par ${min === max ? min : `${min}–${max}`}): ${counts[k]}`;
};
console.log('\nPossible puzzles (ordered pairs, hubs excluded):');
console.log(`  ${label('easy')}   ${label('medium')}   ${label('hard')}`);
console.log(`  not used: ${counts.tooClose} too close, ${counts.tooFar} too far`);

const withPicture = entities.filter((e) => e.image);
console.log(`\nPictures: ${withPicture.length} of ${entities.length} entities`);
const noPicture = entities.filter((e) => !e.image).map((e) => e.name);
if (noPicture.length && noPicture.length < entities.length) console.log(`  none for: ${noPicture.join(', ')}`);
