/**
 * Grows the curated graph from Wikidata (design doc §8.1). Run on your own machine:
 *
 *   npm run import
 *
 * 1. Resolves each seed in data/seeds.json to a Wikidata ID (saved back into seeds.json for review).
 * 2. Fetches English labels and descriptions.
 * 3. Fetches every APPROVED fact (core/wikidataRules.ts) between any two known entities
 *    (seeds + data/manual.json) with a few SPARQL queries.
 * 4. Writes data/imported/dataset.json. Hand-written links in manual.json still win for the same pair.
 *
 * Wikimedia asks automated clients to identify themselves. Set WIKIDATA_CONTACT (an email or URL)
 * to include contact details in the User-Agent: WIKIDATA_CONTACT=you@example.com npm run import
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DatasetInput, EntityInput } from '../src/core/types';
import {
  ALLOWED_PROPERTY_IDS,
  COUNTED_STATEMENT_FILTER,
  EDITION_PROPERTIES,
  FORMER_STATE_PROPERTIES,
  phrase,
  type EditionRelation,
  type FormerStateRelation,
} from '../src/core/wikidataRules';
import { pickBest, toRelationships, type Fact, type SearchHit, type Seed } from './importLib';

const DATA = resolve(import.meta.dirname, '../data');
const SEEDS_FILE = resolve(DATA, 'seeds.json');
const OUT_FILE = resolve(DATA, 'imported/dataset.json');
const API = 'https://www.wikidata.org/w/api.php';
const SPARQL = 'https://query.wikidata.org/sparql';
const contact = process.env.WIKIDATA_CONTACT;
const USER_AGENT = `SixDegreesDatasetImport/0.2${contact ? ` (${contact})` : ''}`;


const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET, or POST a form when `body` is given (long SPARQL queries don't fit in a URL: HTTP 431). */
async function getJson<T>(url: string, attempt = 1, body?: URLSearchParams): Promise<T> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    ...(body ? { body } : {}),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    const wait = Number(res.headers.get('retry-after') ?? 0) * 1000 || 2000 * attempt;
    console.warn(`  Wikidata HTTP ${res.status}, retrying in ${wait / 1000}s…`);
    await sleep(wait);
    return getJson<T>(url, attempt + 1, body);
  }
  if (!res.ok) throw new Error(`Wikidata HTTP ${res.status} for ${url.slice(0, 120)}…`);
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch (e) {
    // The query service cuts a reply short when a query runs out of time.
    if (attempt >= 5) throw e;
    console.warn(`  Wikidata sent an incomplete reply, retrying…`);
    await sleep(2000 * attempt);
    return getJson<T>(url, attempt + 1, body);
  }
}

const sparql = <T>(query: string) => getJson<T>(SPARQL, 1, new URLSearchParams({ format: 'json', query }));

// ---------- 1. Resolve names to QIDs ----------

const sparqlString = (text: string) => JSON.stringify(text); // JSON string escaping is valid SPARQL

/** Exact-label lookup for many names at once (English or language-neutral labels). */
async function candidatesByLabel(names: string[]): Promise<Map<string, SearchHit[]>> {
  const out = new Map<string, SearchHit[]>();
  for (let i = 0; i < names.length; i += 40) {
    const batch = names.slice(i, i + 40);
    // Common nouns are lowercase on Wikidata ("lion", "pizza"), so try both spellings.
    const spellings = (n: string) => [...new Set([n, n.charAt(0).toLowerCase() + n.slice(1)])];
    const values = batch
      .flatMap((n) => spellings(n).flatMap((v) => [`${sparqlString(v)}@en`, `${sparqlString(v)}@mul`]))
      .join(' ');
    const query = `SELECT ?name ?item ?desc ?links WHERE {
      VALUES ?name { ${values} }
      ?item rdfs:label ?name ; wikibase:sitelinks ?links .
      OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }
    }`;
    type B = Record<string, { value: string }>;
    const json = await sparql<{ results: { bindings: B[] } }>(query);
    for (const b of json.results.bindings) {
      const label = b.name!.value;
      const name = batch.find((n) => n.toLowerCase() === label.toLowerCase()) ?? label;
      const id = b.item!.value.split('/').pop()!;
      const hits = out.get(name) ?? [];
      if (!hits.some((h) => h.id === id)) {
        hits.push({ id, label, description: b.desc?.value ?? '', sitelinks: Number(b.links!.value) });
      }
      out.set(name, hits);
    }
    console.log(`  names: ${Math.min(i + 40, names.length)} of ${names.length}`);
    await sleep(1000);
  }
  return out;
}

async function searchByName(name: string): Promise<SearchHit[]> {
  const params = new URLSearchParams({ action: 'wbsearchentities', search: name, language: 'en', type: 'item', limit: '7', format: 'json' });
  return (await getJson<{ search?: SearchHit[] }>(`${API}?${params}`)).search ?? [];
}

async function resolveSeeds(seeds: Seed[]): Promise<string[]> {
  const review: string[] = [];
  const pending = seeds.filter((s) => !s.qid);
  const byLabel = await candidatesByLabel([...new Set(pending.map((s) => s.name))]);
  for (const seed of pending) {
    let hits = byLabel.get(seed.name) ?? [];
    // Fall back to Wikidata's own (fuzzier) search when there's no exact label, or the hint matched nothing.
    if (hits.length === 0 || (seed.hint && !pickBest(seed, hits).confident)) {
      const found = await searchByName(seed.name);
      hits = [...hits, ...found.filter((f) => !hits.some((h) => h.id === f.id))];
      await sleep(300);
    }
    const { hit, confident } = pickBest(seed, hits);
    if (!hit) {
      review.push(`NOT FOUND: "${seed.name}"`);
      continue;
    }
    seed.qid = hit.id;
    if (!confident) review.push(`CHECK: "${seed.name}" → ${hit.id} "${hit.label}" (${hit.description || 'no description'})`);
  }
  return review;
}

// ---------- 2. Labels and descriptions ----------

async function fetchLabels(qids: string[]): Promise<Map<string, { label: string; description: string; aliases: string[] }>> {
  const out = new Map<string, { label: string; description: string; aliases: string[] }>();
  for (let i = 0; i < qids.length; i += 50) {
    const params = new URLSearchParams({
      action: 'wbgetentities',
      ids: qids.slice(i, i + 50).join('|'),
      props: 'labels|descriptions|aliases',
      languages: 'en|mul', // many names now live under the language-neutral "mul" label
      format: 'json',
    });
    type Lang = { en?: { value: string }; mul?: { value: string } };
    type E = { labels?: Lang; descriptions?: Lang; aliases?: { en?: { value: string }[]; mul?: { value: string }[] } };
    const json = await getJson<{ entities: Record<string, E> }>(`${API}?${params}`);
    for (const [id, e] of Object.entries(json.entities)) {
      out.set(id, {
        label: e.labels?.en?.value ?? e.labels?.mul?.value ?? id,
        description: e.descriptions?.en?.value ?? e.descriptions?.mul?.value ?? '',
        aliases: [...(e.aliases?.en ?? []), ...(e.aliases?.mul ?? [])].map((a) => a.value).slice(0, 5),
      });
    }
    await sleep(150);
  }
  return out;
}

// ---------- 3. Facts between known entities ----------

async function fetchFacts(qids: string[]): Promise<Fact[]> {
  const objects = qids.map((q) => `wd:${q}`).join(' ');
  // A FILTER, not a VALUES block: the query service evaluates VALUES first, multiplying everything out.
  const isKnown = (v: string) => `FILTER(${v} IN (${qids.map((q) => `wd:${q}`).join(', ')}))`;
  // Same rules as the live check (src/services/wikidataClient.ts linkQuery): any statement that isn't deprecated.
  const props = ALLOWED_PROPERTY_IDS.map((p) => `(wdt:${p} p:${p} ps:${p})`).join(' ');
  const formerProps = FORMER_STATE_PROPERTIES.map((p) => `wdt:${p}`).join(' ');
  const facts: Fact[] = [];
  for (let i = 0; i < qids.length; i += 60) {
    const subjects = qids
      .slice(i, i + 60)
      .map((q) => `wd:${q}`)
      .join(' ');
    const query =
      // Kept in this order (optimizer "None"): each subject's own statements, then keep those pointing at a known entity.
      `SELECT DISTINCT ?s ?p ?o WHERE { hint:Query hint:optimizer "None" . VALUES ?s { ${subjects} } VALUES (?p ?claim ?ps) { ${props} } ` +
      `?s ?claim ?st . ?st ?ps ?o . ${isKnown('?o')} ${COUNTED_STATEMENT_FILTER} }`;
    const json = await sparql<{ results: { bindings: Record<string, { value: string }>[] } }>(query);
    for (const b of json.results.bindings) {
      const id = (k: string) => b[k]!.value.split('/').pop()!;
      if (id('s') !== id('o')) facts.push({ s: id('s'), p: id('p'), o: id('o') });
    }
    // Places also count as "in" everything further up their chain of P131 (located in), e.g.
    // Manchester → Greater Manchester → North West England → England. Same rule as the live check.
    const chain = `SELECT DISTINCT ?s ?o WHERE { VALUES ?s { ${subjects} } VALUES ?o { ${objects} } ?s wdt:P131/wdt:P131+ ?o . }`;
    const chained = await sparql<{ results: { bindings: Record<string, { value: string }>[] } }>(chain);
    for (const b of chained.results.bindings) {
      const id = (k: string) => b[k]!.value.split('/').pop()!;
      if (id('s') !== id('o')) facts.push({ s: id('s'), p: 'P131', o: id('o') });
    }
    // Countries also take part in what their former states took part in (Germany → World War II via Nazi Germany).
    const former =
      `SELECT DISTINCT ?s ?via ?viaLabel ?rel ?p ?dir ?o WHERE { hint:Query hint:optimizer "None" . VALUES ?s { ${subjects} } ` +
      `{ ?via wdt:P3842 ?s . BIND("P3842" AS ?rel) } UNION { ?via wdt:P1366 ?s . BIND("P1366" AS ?rel) } UNION { ?s wdt:P1365 ?via . BIND("P1365" AS ?rel) } ` +
      `?via wdt:P31 wd:Q3024240 . VALUES ?p { ${formerProps} } ` +
      `{ ?via ?p ?o . BIND("forward" AS ?dir) } UNION { ?o ?p ?via . BIND("reverse" AS ?dir) } ` +
      `${isKnown('?o')} FILTER(?via != ?s && ?o != ?s) ?via rdfs:label ?viaLabel . FILTER(LANG(?viaLabel) = "en") }`;
    const viaFormer = await sparql<{ results: { bindings: Record<string, { value: string }>[] } }>(former);
    for (const b of viaFormer.results.bindings) {
      const id = (k: string) => b[k]!.value.split('/').pop()!;
      if (id('via') === id('o')) continue; // that's a direct link already (e.g. Germany → Nazi Germany)
      facts.push({
        s: id('s'),
        p: id('p'),
        o: id('o'),
        link: {
          property: id('p'),
          direction: b.dir!.value as 'forward' | 'reverse',
          via: { kind: 'former_state', side: 'from', id: id('via'), label: b.viaLabel!.value, relation: b.rel!.value as FormerStateRelation },
        },
      });
    }
    // Recurring events count for what happened at their editions (Federer → Wimbledon via his 2003 title),
    // and an edition links to its event. Same rule as the live check; starts from each subject's own statements.
    const editionOf =
      `{ ?ed wdt:P3450 ?series . BIND("P3450" AS ?rel) } UNION { ?ed wdt:P179 ?series . BIND("P179" AS ?rel) } ` +
      `UNION { ?ed wdt:P31 ?series . FILTER EXISTS { ?ed wdt:P155|wdt:P156 ?neighbour } BIND("P31" AS ?rel) } ` +
      `${isKnown('?series')} FILTER(?ed != ?series && ?series != ?s)`;
    const labels = `OPTIONAL { ?ev rdfs:label ?evLabel . FILTER(LANG(?evLabel) = "en") } OPTIONAL { ?ed rdfs:label ?edLabel . FILTER(LANG(?edLabel) = "en") }`;
    const editions =
      `SELECT DISTINCT ?s ?p ?dir ?ev ?evLabel ?ed ?edLabel ?rel ?series WHERE { hint:Query hint:optimizer "None" . VALUES ?s { ${subjects} } ` +
      `{ VALUES ?p { ${EDITION_PROPERTIES.map((p) => `wdt:${p}`).join(' ')} } { ?s ?p ?ev . BIND("forward" AS ?dir) } UNION { ?ev ?p ?s . BIND("reverse" AS ?dir) } ` +
      `?ev wdt:P361? ?ed . } UNION { ?s wdt:P361? ?ed . } ${editionOf} ${labels} }`; // second branch: ?s is itself (part of) an edition
    const viaEdition = await sparql<{ results: { bindings: Record<string, { value: string }>[] } }>(editions);
    for (const b of viaEdition.results.bindings) {
      const id = (k: string) => b[k]!.value.split('/').pop()!;
      const statement = !!b.p;
      const event = b.ev ? { id: id('ev'), label: b.evLabel?.value ?? id('ev') } : { id: id('s'), label: id('s') };
      facts.push({
        s: id('s'),
        p: statement ? id('p') : id('rel'),
        o: id('series'),
        link: {
          property: statement ? id('p') : id('rel'),
          direction: statement ? (b.dir!.value as 'forward' | 'reverse') : 'forward',
          via: {
            kind: 'edition',
            side: 'to',
            statement,
            event,
            edition: { id: id('ed'), label: b.edLabel?.value ?? id('ed') },
            relation: id('rel') as EditionRelation,
          },
        },
      });
    }
    console.log(`  facts: subjects ${i + 1}–${Math.min(i + 60, qids.length)} of ${qids.length}`);
    await sleep(1000);
  }
  return facts;
}

// ---------- main ----------

const seedsDoc = JSON.parse(readFileSync(SEEDS_FILE, 'utf8')) as { _comment?: string; seeds: Seed[] };
const manual = JSON.parse(readFileSync(resolve(DATA, 'manual.json'), 'utf8')) as DatasetInput;

console.log(`Resolving ${seedsDoc.seeds.filter((s) => !s.qid).length} new seeds…`);
const review = await resolveSeeds(seedsDoc.seeds);
writeFileSync(SEEDS_FILE, `${JSON.stringify(seedsDoc, null, 1)}\n`);

const manualIds = new Set(manual.entities.map((e) => e.id));
const seedById = new Map(seedsDoc.seeds.filter((s) => s.qid).map((s) => [s.qid!, s]));
const allIds = [...new Set([...manualIds, ...seedById.keys()])].sort();

console.log(`Fetching labels for ${seedById.size} seeds…`);
const labels = await fetchLabels([...seedById.keys()]);
// Names as they read in sentences ("the United Kingdom"), used for generated explanations.
const names = new Map<string, string>(manual.entities.map((e) => [e.id, phrase(e)]));
for (const [id, seed] of seedById) if (!names.has(id)) names.set(id, phrase(seed));

console.log(`Fetching approved facts between ${allIds.length} entities…`);
const facts = await fetchFacts(allIds);

const entities: EntityInput[] = [...seedById.values()]
  .filter((s) => !manualIds.has(s.qid!))
  .map((s) => {
    const l = labels.get(s.qid!);
    // The seed's name is the player-facing name; Wikidata's label becomes a search alias if different.
    const aliases = [...new Set([l?.label, ...(l?.aliases ?? [])])].filter(
      (x): x is string => !!x && x.toLowerCase() !== s.name.toLowerCase(),
    );
    return {
      id: s.qid!,
      name: s.name,
      aliases: aliases.slice(0, 5),
      category: s.category,
      description: l?.description ? l.description.charAt(0).toUpperCase() + l.description.slice(1) : '',
      ...(s.hub ? { hub: true } : {}),
      ...(s.the ? { the: true } : {}),
    };
  });
const relationships = toRelationships(facts, names);

mkdirSync(resolve(DATA, 'imported'), { recursive: true });
writeFileSync(OUT_FILE, `${JSON.stringify({ entities, relationships }, null, 1)}\n`);

const degree = new Map<string, number>();
for (const r of relationships) for (const id of [r.source, r.target]) degree.set(id, (degree.get(id) ?? 0) + 1);
const lonely = entities.filter((e) => (degree.get(e.id) ?? 0) === 0).map((e) => e.name);

console.log(`\n✅ Wrote data/imported/dataset.json: ${entities.length} entities, ${relationships.length} relationships.`);
if (lonely.length) console.log(`\n⚠️  No approved links to anything else (add manual links or remove): ${lonely.join(', ')}`);
if (review.length) console.log(`\n🔎 Review these matches (fix the qid in data/seeds.json if wrong, then re-run):\n  ${review.join('\n  ')}`);
console.log('\nNext: npm run data && npm run report, then skim the diff of data/imported/dataset.json.');
