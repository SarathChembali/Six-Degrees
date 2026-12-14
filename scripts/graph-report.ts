/** Prints dataset health: degree distribution, best-connected entities, and how many puzzles each difficulty has. */
import { distancesFrom } from '../src/core/bfs';
import { buildGraphData } from '../src/core/dataset';
import { Graph } from '../src/core/graph';
import { difficultyFor } from '../src/core/puzzles';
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

const counts = { easy: 0, medium: 0, hard: 0, tooFar: 0 };
const endpoints = entities.filter((e) => !e.hub);
for (const a of endpoints) {
  const dist = distancesFrom(g, a.id);
  for (const b of endpoints) {
    const d = dist.get(b.id);
    if (a.id === b.id || d === undefined || d < 2) continue;
    if (d > 6) counts.tooFar++;
    else counts[difficultyFor(d)]++;
  }
}
console.log('\nPossible puzzles (ordered pairs, hubs excluded):');
console.log(`  easy (2): ${counts.easy}   medium (3–4): ${counts.medium}   hard (5–6): ${counts.hard}   >6: ${counts.tooFar}`);
