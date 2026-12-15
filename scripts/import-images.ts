/**
 * Finds a free-licensed picture for every entity (design: Evidence Board polaroids).
 *
 *   npm run import:images
 *
 * 1. Asks Wikidata for each entity's photo (P18), logo (P154) and flag (P41).
 * 2. Asks Wikimedia Commons for a thumbnail, the author and the licence of the chosen file.
 * 3. Writes data/imported/images.json, keyed by entity ID. Files without a known licence are skipped.
 *
 * Pictures are not downloaded: the game loads the thumbnails from upload.wikimedia.org.
 * Like import-wikidata.ts this runs in the "Import from Wikidata" GitHub Actions workflow.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isValidImage } from '../src/core/dataset';
import type { EntityImage } from '../src/core/types';
import { cleanCredit, commonsFileName, IMAGE_PROPERTIES, pickImageFile, type ImageProperty } from './importLib';
import { loadDataset } from './loadDataset';

const OUT_FILE = resolve(import.meta.dirname, '../data/imported/images.json');
const SPARQL = 'https://query.wikidata.org/sparql';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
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
  query?: {
    normalized?: { from: string; to: string }[];
    pages?: Record<string, { title: string; missing?: string; imageinfo?: ImageInfo[] }>;
  };
}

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

const chosen = new Map<string, { file: string; kind: EntityImage['kind'] }>();
for (const e of entities) {
  const pick = pickImageFile(e.category, files.get(e.id) ?? {});
  if (pick) chosen.set(e.id, pick);
}
console.log(`  ${chosen.size} of ${ids.length} have a picture on Wikidata.`);

// ---------- 2. Thumbnail, author and licence on Commons ----------
const infoByTitle = new Map<string, ImageInfo>();
const titles = [...new Set([...chosen.values()].map((c) => `File:${c.file}`))];
for (let i = 0; i < titles.length; i += 50) {
  const batch = titles.slice(i, i + 50);
  const url =
    `${COMMONS}?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${THUMB_WIDTH}` +
    `&iiextmetadatafilter=Artist|Credit|LicenseShortName&titles=${encodeURIComponent(batch.join('|'))}`;
  const json = await getJson<CommonsResponse>(url);
  const renamed = new Map((json.query?.normalized ?? []).map((n) => [n.to, n.from]));
  for (const page of Object.values(json.query?.pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    infoByTitle.set(renamed.get(page.title) ?? page.title, info);
    infoByTitle.set(page.title, info);
  }
  console.log(`  commons: files ${i + 1}–${Math.min(i + 50, titles.length)} of ${titles.length}`);
  await sleep(1000);
}

const images: Record<string, EntityImage> = {};
const skipped: string[] = [];
for (const e of entities) {
  const c = chosen.get(e.id);
  if (!c) continue;
  const info = infoByTitle.get(`File:${c.file}`);
  const meta = info?.extmetadata ?? {};
  const image: EntityImage = {
    url: info?.thumburl ?? '',
    page: info?.descriptionurl ?? '',
    credit: cleanCredit(meta.Artist?.value) || cleanCredit(meta.Credit?.value) || 'Wikimedia Commons',
    license: cleanCredit(meta.LicenseShortName?.value),
    kind: c.kind,
  };
  if (isValidImage(image)) images[e.id] = image;
  else skipped.push(`${e.name} (${c.file})`);
}

mkdirSync(resolve(OUT_FILE, '..'), { recursive: true });
const sorted = Object.fromEntries(Object.entries(images).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(OUT_FILE, `${JSON.stringify(sorted, null, 1)}\n`);

const count = (k: EntityImage['kind']) => Object.values(images).filter((i) => i.kind === k).length;
const without = entities.filter((e) => !images[e.id]).map((e) => e.name);
console.log(`\n✅ Wrote data/imported/images.json: ${Object.keys(images).length} of ${ids.length} entities have a picture`);
console.log(`   (${count('photo')} photos, ${count('logo')} logos, ${count('flag')} flags).`);
if (skipped.length) console.log(`\n⚠️  Skipped (no thumbnail or licence on Commons): ${skipped.join(', ')}`);
if (without.length) console.log(`\n📷 No picture (will show a sketch): ${without.join(', ')}`);
