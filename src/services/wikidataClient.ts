import { isValidImage } from '../core/dataset';
import { cleanCredit, IMAGE_PROPERTIES, pickImageFile, type ImageProperty } from '../core/images';
import { ALLOWED_PROPERTY_IDS } from '../core/wikidataRules';
import type { Category, EntityId, EntityImage } from '../core/types';

export const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
export const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
/** A standard Wikimedia thumbnail width. */
const THUMB_WIDTH = 330;

export interface WikidataLink {
  property: string; // e.g. "P54"
  /** forward: the statement is `from —P→ to`. reverse: the statement is `to —P→ from`. */
  direction: 'forward' | 'reverse';
}

export interface WikidataSearchResult {
  id: EntityId;
  label: string;
  description: string;
}

export class WikidataUnavailableError extends Error {}

const QID = /^Q\d+$/;

/** How many "located in" steps up the live check follows (Manchester → … → England is 4). */
export const MAX_LOCATION_HOPS = 5;

/** `wd:start` located in … located in `wd:end`, exactly `hops` steps, written from the start upward. */
function locationChain(start: EntityId, end: EntityId, hops: number): string {
  const nodes = [`wd:${start}`, ...Array.from({ length: hops - 1 }, (_, i) => `?up${i + 1}`), `wd:${end}`];
  return nodes
    .slice(0, -1)
    .map((n, i) => `${n} wdt:P131 ${nodes[i + 1]} .`)
    .join(' ');
}

/**
 * Builds the one SPARQL query that finds approved facts between two items, in either direction.
 * Location also counts through a chain of "located in" (P131) statements, so Manchester → England
 * holds even though Wikidata records Manchester → Greater Manchester → North West England → England.
 *
 * The chain is spelled out step by step from the smaller place upward, and the query planner is
 * told to keep that order: left to itself it may start from the country and walk through
 * everything located in it (thousands of places), which made checks like Germany → Auschwitz time out.
 */
export function linkQuery(from: EntityId, to: EntityId, properties: readonly string[] = ALLOWED_PROPERTY_IDS): string {
  if (!QID.test(from) || !QID.test(to)) throw new Error(`Not a Wikidata ID: ${from} / ${to}`);
  const values = properties.map((p) => `wdt:${p}`).join(' ');
  const direct = `{ VALUES ?p { ${values} } { wd:${from} ?p wd:${to} . BIND("forward" AS ?dir) } UNION { wd:${to} ?p wd:${from} . BIND("reverse" AS ?dir) } }`;
  if (!properties.includes('P131')) return `SELECT ?p ?dir WHERE { ${direct} }`;
  const chains: string[] = [];
  for (let hops = 2; hops <= MAX_LOCATION_HOPS; hops++) {
    chains.push(`{ ${locationChain(from, to, hops)} BIND(wdt:P131 AS ?p) BIND("forward" AS ?dir) }`);
    chains.push(`{ ${locationChain(to, from, hops)} BIND(wdt:P131 AS ?p) BIND("reverse" AS ?dir) }`);
  }
  return `SELECT DISTINCT ?p ?dir WHERE { hint:Query hint:optimizer "None" . ${direct} UNION ${chains.join(' UNION ')} }`;
}

interface SparqlResponse {
  results: { bindings: { p?: { value: string }; dir?: { value: string } }[] };
}

interface SearchResponse {
  search?: { id: string; label?: string; description?: string; display?: { label?: { value: string } } }[];
}

/**
 * Talks to Wikidata straight from the browser (both endpoints allow CORS).
 * Results are cached for the session, so repeated checks cost nothing.
 */
export class WikidataClient {
  private readonly linkCache = new Map<string, Promise<WikidataLink[]>>();
  private readonly searchCache = new Map<string, Promise<WikidataSearchResult[]>>();
  private readonly imageCache = new Map<string, Promise<EntityImage | null>>();
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: { fetch?: typeof fetch; timeoutMs?: number } = {}) {
    this.fetchFn = options.fetch ?? ((...args) => fetch(...args));
    this.timeoutMs = options.timeoutMs ?? 4000;
  }

  /** All approved facts linking `from` and `to`, best first. Throws WikidataUnavailableError on network trouble. */
  findLinks(from: EntityId, to: EntityId): Promise<WikidataLink[]> {
    const key = `${from}|${to}`;
    let pending = this.linkCache.get(key);
    if (!pending) {
      pending = this.getJson<SparqlResponse>(
        `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(linkQuery(from, to))}`,
        { Accept: 'application/sparql-results+json' },
      ).then(parseLinks);
      pending.catch(() => this.linkCache.delete(key)); // don't cache failures
      this.linkCache.set(key, pending);
    }
    return pending;
  }

  /** Wikidata's own search (labels and aliases), English. */
  search(query: string, limit = 7): Promise<WikidataSearchResult[]> {
    const q = query.trim();
    if (q.length < 2) return Promise.resolve([]);
    const key = `${q.toLowerCase()}|${limit}`;
    let pending = this.searchCache.get(key);
    if (!pending) {
      const params = new URLSearchParams({
        action: 'wbsearchentities',
        search: q,
        language: 'en',
        uselang: 'en',
        type: 'item',
        limit: String(limit),
        format: 'json',
        origin: '*',
      });
      pending = this.getJson<SearchResponse>(`${WIKIDATA_API}?${params}`).then((json) =>
        (json.search ?? [])
          .filter((r) => QID.test(r.id))
          .map((r) => ({ id: r.id, label: r.display?.label?.value ?? r.label ?? r.id, description: r.description ?? '' })),
      );
      pending.catch(() => this.searchCache.delete(key));
      this.searchCache.set(key, pending);
    }
    return pending;
  }

  /**
   * A picture for an item found live (curated entities already ship theirs): its photo, logo or
   * flag on Wikidata, with thumbnail, author and licence from Commons. null if there is none or
   * Wikimedia can't be reached: a missing picture never blocks play.
   */
  image(id: EntityId, category: Category = 'other'): Promise<EntityImage | null> {
    if (!QID.test(id)) return Promise.resolve(null);
    let pending = this.imageCache.get(id);
    if (!pending) {
      pending = this.fetchImage(id, category).catch(() => null);
      this.imageCache.set(id, pending);
    }
    return pending;
  }

  private async fetchImage(id: EntityId, category: Category): Promise<EntityImage | null> {
    const params = new URLSearchParams({ action: 'wbgetentities', ids: id, props: 'claims', format: 'json', origin: '*' });
    const json = await this.getJson<{
      entities?: Record<string, { claims?: Record<string, { mainsnak?: { datavalue?: { value?: unknown } } }[]> }>;
    }>(`${WIKIDATA_API}?${params}`);
    const claims = json.entities?.[id]?.claims ?? {};
    const files: Partial<Record<ImageProperty, string>> = {};
    for (const p of Object.keys(IMAGE_PROPERTIES) as ImageProperty[]) {
      const value = claims[p]?.[0]?.mainsnak?.datavalue?.value;
      if (typeof value === 'string') files[p] = value;
    }
    const pick = pickImageFile(category, files);
    if (!pick) return null;

    const info = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiurlwidth: String(THUMB_WIDTH),
      iiextmetadatafilter: 'Artist|Credit|LicenseShortName',
      titles: `File:${pick.file}`,
      origin: '*',
    });
    const commons = await this.getJson<{
      query?: { pages?: { imageinfo?: { thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] }[] };
    }>(`${COMMONS_API}?${info}`);
    const ii = commons.query?.pages?.[0]?.imageinfo?.[0];
    const meta = ii?.extmetadata ?? {};
    const image: EntityImage = {
      url: (ii?.thumburl ?? '').split('?')[0]!,
      page: ii?.descriptionurl ?? '',
      credit: cleanCredit(meta.Artist?.value) || cleanCredit(meta.Credit?.value) || 'Wikimedia Commons',
      license: cleanCredit(meta.LicenseShortName?.value),
      kind: pick.kind,
    };
    return isValidImage(image) ? image : null;
  }

  private async getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url, { headers, signal: controller.signal });
      if (!res.ok) throw new WikidataUnavailableError(`Wikidata returned HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof WikidataUnavailableError) throw e;
      throw new WikidataUnavailableError(e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Turns SPARQL bindings into links, ordered by the rule list (then forward before reverse). */
export function parseLinks(json: SparqlResponse): WikidataLink[] {
  const links: WikidataLink[] = [];
  for (const b of json.results.bindings) {
    const property = b.p?.value.split('/').pop() ?? '';
    const direction = b.dir?.value;
    if (!ALLOWED_PROPERTY_IDS.includes(property)) continue;
    if (direction !== 'forward' && direction !== 'reverse') continue;
    if (links.some((l) => l.property === property && l.direction === direction)) continue;
    links.push({ property, direction });
  }
  const rank = (l: WikidataLink) => ALLOWED_PROPERTY_IDS.indexOf(l.property) * 2 + (l.direction === 'forward' ? 0 : 1);
  return links.sort((a, b) => rank(a) - rank(b));
}
