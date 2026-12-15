import { ALLOWED_PROPERTY_IDS } from '../core/wikidataRules';
import type { EntityId } from '../core/types';

export const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
export const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';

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

/**
 * Builds the one SPARQL query that finds approved facts between two items, in either direction.
 * Location also counts through a chain of "located in" (P131) statements, so Manchester → England
 * holds even though Wikidata records Manchester → Greater Manchester → North West England → England.
 */
export function linkQuery(from: EntityId, to: EntityId, properties: readonly string[] = ALLOWED_PROPERTY_IDS): string {
  if (!QID.test(from) || !QID.test(to)) throw new Error(`Not a Wikidata ID: ${from} / ${to}`);
  const values = properties.map((p) => `wdt:${p}`).join(' ');
  const direct = `{ VALUES ?p { ${values} } { wd:${from} ?p wd:${to} . BIND("forward" AS ?dir) } UNION { wd:${to} ?p wd:${from} . BIND("reverse" AS ?dir) } }`;
  if (!properties.includes('P131')) return `SELECT ?p ?dir WHERE { ${direct} }`;
  const chain =
    `{ wd:${from} wdt:P131/wdt:P131+ wd:${to} . BIND(wdt:P131 AS ?p) BIND("forward" AS ?dir) }` +
    ` UNION { wd:${to} wdt:P131/wdt:P131+ wd:${from} . BIND(wdt:P131 AS ?p) BIND("reverse" AS ?dir) }`;
  return `SELECT DISTINCT ?p ?dir WHERE { ${direct} UNION ${chain} }`;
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
