/**
 * Checks every entity's Wikidata ID against Wikidata's English label, so typos in IDs are caught.
 * Needs internet access to www.wikidata.org. Run on your machine: `npm run verify-qids`.
 */
import { loadDataset } from './loadDataset';

const { entities } = loadDataset();
const ids = entities.map((e) => e.id);
const mismatches: string[] = [];

for (let i = 0; i < ids.length; i += 50) {
  const batch = ids.slice(i, i + 50);
  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels&languages=en|mul&ids=${batch.join('|')}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'SixDegreesGame/0.1 (dataset verification script)' } });
  if (!res.ok) throw new Error(`Wikidata returned HTTP ${res.status}`);
  const json = (await res.json()) as {
    entities: Record<string, { labels?: { en?: { value: string }; mul?: { value: string } }; missing?: string }>;
  };
  for (const id of batch) {
    const ours = entities.find((e) => e.id === id)!;
    const theirs = json.entities[id];
    const label = theirs?.labels?.en?.value ?? theirs?.labels?.mul?.value; // names often use the language-neutral label
    if (!theirs || theirs.missing !== undefined || !label) mismatches.push(`${id}: missing on Wikidata (ours: "${ours.name}")`);
    else if (label.toLowerCase() !== ours.name.toLowerCase()) mismatches.push(`${id}: Wikidata says "${label}", ours says "${ours.name}"`);
  }
}

if (mismatches.length === 0) console.log(`✅ All ${ids.length} IDs match their Wikidata labels.`);
else {
  console.log(`Review these ${mismatches.length} (a different label is fine if it's the same thing):`);
  for (const m of mismatches) console.log(`  • ${m}`);
}
