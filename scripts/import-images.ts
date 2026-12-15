/**
 * Finds a free-licensed picture for every entity (design: Evidence Board polaroids).
 *
 *   npm run import:images
 *
 * 1. Asks Wikidata for each entity's photo (P18), logo (P154) and flag (P41).
 * 2. Asks Wikimedia Commons for a thumbnail, the author and the licence of the chosen file.
 * 3. For entities with none: the free lead image of their English Wikipedia article, else the
 *    picture of a closely related item (franchise, parent, creator…), captioned "pictured: …".
 * 4. Writes data/imported/images.json, keyed by entity ID. Files without a known licence are skipped.
 *
 * Pictures are not downloaded: the game loads the thumbnails from Wikimedia's servers.
 * Like import-wikidata.ts this runs in the "Import from Wikidata" GitHub Actions workflow.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isValidImage } from '../src/core/dataset';
import type { EntityImage } from '../src/core/types';
import {
  cleanCredit,
  commonsFileName,
  IMAGE_PROPERTIES,
  pickImageFile,
  pickRelatedPicture,
  RELATED_PICTURE_PROPERTIES,
  type ImageProperty,
  type RelatedPicture,
} from './importLib';
import { loadDataset } from './loadDataset';

const OUT_FILE = resolve(import.meta.dirname, '../data/imported/images.json');
const SPARQL = 'https://query.wikidata.org/sparql';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const WIKIPEDIA = 'https://en.wikipedia.org/w/api.php';
/** A standard Wikimedia thumbnail width (other widths may be refused). */
const THUMB_WIDTH = 330;
const contact = process.env.WIKIDATA_CONTACT;
const USER_AGENT = `SixDegreesImageImport/0.1${contact ? ` (${contact})` : ''}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string, attempt = 1): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    const wait = Number(res.headers.get('retry-after') ?? 0) * 1000 || 2000 * attempt;
    console.warn(`  HTTP ${res.status}, retrying in ${wait / 1000}s…`);
    await sleep(wait);
    return getJson<T>(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.slice(0, 120)}…`);
  return (await res.json()) as T;
}

interface ImageInfo {
  thumburl?: string;
  descriptionurl?: string;
  extmetadata?: Record<string, { value?: string }>;
}
interface CommonsResponse {
  continue?: Record<string, string>;
  warnings?: unknown;
  query?: {
    normalized?: { from: string; to: string }[];
    pages?: Record<string, { title: string; missing?: string; imageinfo?: ImageInfo[] }>;
  };
}

/** Commons answers big requests in parts: follow `continue` until every file has its info. */
async function fetchImageInfo(batch: string[]): Promise<Map<string, ImageInfo>> {
  const out = new Map<string, ImageInfo>();
  const base =
    `${COMMONS}?action=query&format=json&formatversion=1&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${THUMB_WIDTH}` +
    `&iiextmetadatafilter=Artist|Credit|LicenseShortName&titles=${encodeURIComponent(batch.join('|'))}`;
  let cont: Record<string, string> | undefined = {};
  for (let part = 0; cont && part < 20; part++) {
    const extra = Object.entries(cont)
      .map(([k, v]) => `&${k}=${encodeURIComponent(v)}`)
      .join('');
    const json: CommonsResponse = await getJson<CommonsResponse>(base + extra);
    if (json.warnings) console.warn('  commons warnings:', JSON.stringify(json.warnings).slice(0, 300));
    const renamed = new Map((json.query?.normalized ?? []).map((n) => [n.to, n.from]));
    for (const page of Object.values(json.query?.pages ?? {})) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const merged = { ...out.get(page.title), ...info };
      out.set(page.title, merged);
      const original = renamed.get(page.title);
      if (original) out.set(original, merged);
    }
    cont = json.continue;
    if (cont) await sleep(500);
  }
  return out;
}

/** Thumbnail URL without the tracking query Commons appends. */
const cleanUrl = (url: string | undefined) => (url ?? '').split('?')[0]!;

const dataset = loadDataset();
const entities = dataset.entities;
const ids = entities.map((e) => e.id);

// ---------- 1. Picture files on Wikidata ----------
console.log(`Looking up pictures for ${ids.length} entities…`);
const files = new Map<string, Partial<Record<ImageProperty, string>>>();
const props = Object.keys(IMAGE_PROPERTIES).map((p) => `wdt:${p}`).join(' ');
for (let i = 0; i < ids.length; i += 100) {
  const values = ids.slice(i, i + 100).map((q) => `wd:${q}`).join(' ');
  const query = `SELECT ?item ?p ?file WHERE { VALUES ?item { ${values} } VALUES ?p { ${props} } ?item ?p ?file . }`;
  const json = await getJson<{ results: { bindings: Record<string, { value: string }>[] } }>(
    `${SPARQL}?format=json&query=${encodeURIComponent(query)}`,
  );
  for (const b of json.results.bindings) {
    const id = b.item!.value.split('/').pop()!;
    const p = b.p!.value.split('/').pop()! as ImageProperty;
    const entry = files.get(id) ?? {};
    entry[p] ??= commonsFileName(b.file!.value); // first value = Wikidata's preferred one
    files.set(id, entry);
  }
  await sleep(1000);
}

interface Candidate {
  file: string;
  kind: EntityImage['kind'];
  pictured?: string;
}
type Bindings = { results: { bindings: Record<string, { value: string }>[] } };
const sparql = (query: string) => getJson<Bindings>(`${SPARQL}?format=json&query=${encodeURIComponent(query)}`);
const qid = (uri: string) => uri.split('/').pop()!;

const infoByTitle = new Map<string, ImageInfo>();
/** Fetches Commons info for any files not looked up yet. */
async function lookUp(files: string[]): Promise<void> {
  const titles = [...new Set(files.map((f) => `File:${f}`))].filter((t) => !infoByTitle.has(t));
  for (let i = 0; i < titles.length; i += 25) {
    for (const [title, info] of await fetchImageInfo(titles.slice(i, i + 25))) infoByTitle.set(title, info);
    console.log(`  commons: files ${i + 1}–${Math.min(i + 25, titles.length)} of ${titles.length}`);
    await sleep(1000);
  }
}

function toImage(c: Candidate): EntityImage {
  const info = infoByTitle.get(`File:${c.file}`);
  const meta = info?.extmetadata ?? {};
  return {
    url: cleanUrl(info?.thumburl),
    page: info?.descriptionurl ?? '',
    credit: cleanCredit(meta.Artist?.value) || cleanCredit(meta.Credit?.value) || 'Wikimedia Commons',
    license: cleanCredit(meta.LicenseShortName?.value),
    kind: c.kind,
    ...(c.pictured ? { pictured: c.pictured } : {}),
  };
}

const images: Record<string, EntityImage> = {};
const skipped: string[] = [];
/** Tries one candidate per entity; keeps the ones Commons can serve with a credit and licence. */
async function tryCandidates(candidates: Map<string, Candidate>, label: string): Promise<void> {
  await lookUp([...candidates.values()].map((c) => c.file));
  let found = 0;
  for (const [id, c] of candidates) {
    if (images[id]) continue;
    const image = toImage(c);
    if (isValidImage(image)) {
      images[id] = image;
      found++;
    } else {
      skipped.push(`${entities.find((e) => e.id === id)?.name} (${c.file})`);
      if (skipped.length <= 3) console.warn(`  no usable info for ${c.file}:`, JSON.stringify(infoByTitle.get(`File:${c.file}`) ?? null).slice(0, 400));
    }
  }
  console.log(`  ${label}: ${found} pictures.`);
}
const missing = () => entities.filter((e) => !images[e.id]);

// ---------- 2. The entity's own photo, logo or flag ----------
const own = new Map<string, Candidate>();
for (const e of entities) {
  const pick = pickImageFile(e.category, files.get(e.id) ?? {});
  if (pick) own.set(e.id, pick);
}
console.log(`  ${own.size} of ${ids.length} have a picture on Wikidata.`);
await tryCandidates(own, 'own pictures');

// ---------- 3. Fallback: the lead image of the English Wikipedia article (free files only) ----------
if (missing().length) {
  const values = missing().map((e) => `wd:${e.id}`).join(' ');
  const titles = await sparql(
    `SELECT ?item ?title WHERE { VALUES ?item { ${values} } ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }`,
  );
  const idByTitle = new Map(titles.results.bindings.map((b) => [b.title!.value, qid(b.item!.value)]));
  const lead = new Map<string, Candidate>();
  const all = [...idByTitle.keys()];
  for (let i = 0; i < all.length; i += 40) {
    const json = await getJson<{
      query?: { normalized?: { from: string; to: string }[]; pages?: Record<string, { title: string; pageimage?: string }> };
    }>(
      `${WIKIPEDIA}?action=query&format=json&formatversion=1&prop=pageimages&piprop=name&pilicense=free&redirects=1` +
        `&titles=${encodeURIComponent(all.slice(i, i + 40).join('|'))}`,
    );
    const from = new Map((json.query?.normalized ?? []).map((n) => [n.to, n.from]));
    for (const page of Object.values(json.query?.pages ?? {})) {
      const id = idByTitle.get(page.title) ?? idByTitle.get(from.get(page.title) ?? '');
      if (id && page.pageimage) lead.set(id, { file: page.pageimage.replace(/_/g, ' '), kind: 'photo' });
    }
    await sleep(1000);
  }
  await tryCandidates(lead, 'Wikipedia lead images');
}

// ---------- 4. Fallback: a closely related item's picture, captioned "pictured: …" ----------
if (missing().length) {
  const values = missing().map((e) => `wd:${e.id}`).join(' ');
  const rel = RELATED_PICTURE_PROPERTIES.filter((p) => p.startsWith('P'))
    .map((p) => `wdt:${p}`)
    .join(' ');
  const json = await sparql(
    // hint:optimizer "None" keeps the written order: start from our few items, not from every picture on Wikidata.
    `SELECT ?item ?p ?label ?file ?date WHERE { hint:Query hint:optimizer "None" . VALUES ?item { ${values} } ` +
      `{ VALUES ?p { ${rel} } ?item ?p ?other . } ` +
      `UNION { ?other wdt:P179 ?item . BIND("edition" AS ?p) OPTIONAL { ?other wdt:P585 ?date } } ` +
      `UNION { ?other wdt:P31 ?item ; wdt:P585 ?date . BIND("edition" AS ?p) } ` +
      `?other wdt:P18 ?file ; rdfs:label ?label . FILTER(LANG(?label) = "en") }`,
  );
  const options = new Map<string, RelatedPicture[]>();
  for (const b of json.results.bindings) {
    const id = qid(b.item!.value);
    const list = options.get(id) ?? [];
    list.push({
      property: qid(b.p!.value),
      label: b.label!.value,
      file: commonsFileName(b.file!.value),
      ...(b.date ? { date: b.date.value } : {}),
    });
    options.set(id, list);
  }
  const related = new Map<string, Candidate>();
  for (const [id, list] of options) {
    const pick = pickRelatedPicture(list);
    if (!pick) continue;
    const name = entities.find((e) => e.id === id)?.name ?? '';
    const same = pick.label.toLowerCase() === name.toLowerCase();
    related.set(id, { file: pick.file, kind: 'photo', ...(same ? {} : { pictured: pick.label }) });
  }
  await tryCandidates(related, 'related pictures');
}

mkdirSync(resolve(OUT_FILE, '..'), { recursive: true });
const sorted = Object.fromEntries(Object.entries(images).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(OUT_FILE, `${JSON.stringify(sorted, null, 1)}\n`);

const count = (k: EntityImage['kind']) => Object.values(images).filter((i) => i.kind === k).length;
const without = entities.filter((e) => !images[e.id]).map((e) => e.name);
console.log(`\n✅ Wrote data/imported/images.json: ${Object.keys(images).length} of ${ids.length} entities have a picture`);
console.log(`   (${count('photo')} photos, ${count('logo')} logos, ${count('flag')} flags; ${Object.values(images).filter((i) => i.pictured).length} show something related).`);
if (skipped.length) console.log(`\n⚠️  Skipped (no thumbnail or licence on Commons): ${skipped.join(', ')}`);
if (without.length) console.log(`\n📷 Still no picture: ${without.join(', ')}`);
