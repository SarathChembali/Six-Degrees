import { isValidImage } from '../core/dataset';
import { cleanCredit, IMAGE_PROPERTIES, pickImageFile, type ImageProperty } from '../core/images';
import {
  ALLOWED_PROPERTY_IDS,
  COUNTED_STATEMENT_FILTER,
  EDITION_PROPERTIES,
  EDITION_RELATIONS,
  FORMER_STATE_PROPERTIES,
  FORMER_STATE_RELATIONS,
  type EditionRelation,
  type FormerStateRelation,
} from '../core/wikidataRules';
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
  /** Set when the fact is about something standing in for one of the two items; see LinkVia. */
  via?: LinkVia;
}

/**
 * What stands in for the item on `side` ('from' or 'to'):
 * - former_state: a former state of that country (Nazi Germany for Germany). The statement reads
 *   with the former state in that item's place.
 * - edition: that item is a recurring event, and the statement is about `event`, an edition of it
 *   or part of one (Federer won "2003 Wimbledon – men's singles", part of "2003 Wimbledon", an edition
 *   of Wimbledon). With `statement: false` the other item is itself that event: there is no statement,
 *   and `property` is the edition relation.
 */
export type LinkVia =
  | { kind: 'former_state'; side: 'from' | 'to'; id: EntityId; label: string; relation: FormerStateRelation }
  | {
      kind: 'edition';
      side: 'from' | 'to';
      statement: boolean;
      event: { id: EntityId; label: string };
      edition: { id: EntityId; label: string };
      relation: EditionRelation;
    };

export interface WikidataSearchResult {
  id: EntityId;
  label: string;
  description: string;
}

/** Wikidata couldn't answer. The message says how, in words fit for the check log. */
export class WikidataUnavailableError extends Error {
  constructor(
    message: string,
    readonly kind: 'timeout' | 'http' | 'network' | 'bad_reply' = 'network',
  ) {
    super(message);
  }
}

const HTTP_MEANING: Record<number, string> = {
  429: 'too many requests: Wikidata is rate-limiting this browser',
  500: 'Wikidata server error, often a query that ran out of time on their side',
  502: 'Wikidata is overloaded or restarting',
  503: 'Wikidata is overloaded or down for maintenance',
  504: 'Wikidata took too long to answer',
};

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

/** Wikidata's "historical country": the only kind of item that stands in for a country today. */
const HISTORICAL_COUNTRY = 'Q3024240';

/** `subject —P→ object` in any statement that counts (wdt: alone sees only the best-ranked ones). */
function anyRankStatement(subject: string, object: string): string {
  return `${subject} ?claim ?st . ?st ?ps ${object} . ${COUNTED_STATEMENT_FILTER}`;
}

/** A former state of `country` (bound to ?via), with how Wikidata relates the two (?rel). */
function formerStatesOf(country: string): string {
  const rel: Record<FormerStateRelation, string> = {
    P3842: `?via wdt:P3842 ${country} .`,
    P1366: `?via wdt:P1366 ${country} .`,
    P1365: `${country} wdt:P1365 ?via .`,
  };
  const branches = FORMER_STATE_RELATIONS.map((r) => `{ ${rel[r]} BIND("${r}" AS ?rel) }`).join(' UNION ');
  return `${branches} ?via wdt:P31 wd:${HISTORICAL_COUNTRY} . FILTER(?via != ${country})`;
}

/** ?ed is an edition of `series`: sports season of, part of the series, or an instance with a previous/next edition. */
function editionOf(series: string): string {
  const rel: Record<EditionRelation, string> = {
    P3450: `?ed wdt:P3450 ${series} .`,
    P179: `?ed wdt:P179 ${series} .`,
    P31: `?ed wdt:P31 ${series} . FILTER EXISTS { ?ed wdt:P155|wdt:P156 ?neighbour }`,
  };
  return `${EDITION_RELATIONS.map((r) => `{ ${rel[r]} BIND("${r}" AS ?rel) }`).join(' UNION ')} FILTER(?ed != ${series})`;
}

const label = (v: string) => `OPTIONAL { ${v} rdfs:label ${v}Label . FILTER(LANG(${v}Label) = "en") }`;

/**
 * Builds the one SPARQL query that finds approved facts between two items, in either direction.
 *
 * - Any statement counts unless Wikidata marks it deprecated: Auschwitz was in Nazi Germany even
 *   though its preferred "country" today is Poland. Hedged ones ("de facto") count only if preferred.
 * - Location also counts through a chain of "located in" (P131) statements, so Manchester → England
 *   holds even though Wikidata records Manchester → Greater Manchester → North West England → England.
 *   The chain is spelled out step by step from the smaller place upward, and the query planner is
 *   told to keep that order: left to itself it may start from the country and walk through
 *   everything located in it (thousands of places), which made checks like Germany → Auschwitz time out.
 * - A country also counts as taking part in what its former states took part in (Germany → World War II
 *   through Nazi Germany); see FORMER_STATE_PROPERTIES.
 * - A recurring event counts for what happened at its editions (Federer → Wimbledon through his
 *   2003 men's singles title); see EDITION_PROPERTIES. These parts start from the other item's own
 *   statements and only then check the edition, so they never list every edition of something.
 */
export function linkQuery(from: EntityId, to: EntityId, properties: readonly string[] = ALLOWED_PROPERTY_IDS): string {
  if (!QID.test(from) || !QID.test(to)) throw new Error(`Not a Wikidata ID: ${from} / ${to}`);
  const [f, t] = [`wd:${from}`, `wd:${to}`];
  const values = properties.map((p) => `(wdt:${p} p:${p} ps:${p})`).join(' ');
  const parts = [
    `{ VALUES (?p ?claim ?ps) { ${values} } { ${anyRankStatement(f, t)} BIND("forward" AS ?dir) } UNION { ${anyRankStatement(t, f)} BIND("reverse" AS ?dir) } }`,
  ];
  if (properties.includes('P131'))
    for (let hops = 2; hops <= MAX_LOCATION_HOPS; hops++) {
      parts.push(`{ ${locationChain(from, to, hops)} BIND(wdt:P131 AS ?p) BIND("forward" AS ?dir) }`);
      parts.push(`{ ${locationChain(to, from, hops)} BIND(wdt:P131 AS ?p) BIND("reverse" AS ?dir) }`);
    }
  const former = FORMER_STATE_PROPERTIES.filter((p) => properties.includes(p));
  if (former.length > 0)
    for (const side of ['from', 'to'] as const) {
      const [a, b] = side === 'from' ? ['?via', t] : [f, '?via'];
      parts.push(
        `{ ${formerStatesOf(side === 'from' ? f : t)} VALUES ?p { ${former.map((p) => `wdt:${p}`).join(' ')} } ` +
          `{ ${a} ?p ${b} . BIND("forward" AS ?dir) } UNION { ${b} ?p ${a} . BIND("reverse" AS ?dir) } ` +
          `BIND("${side}" AS ?side) BIND("former_state" AS ?kind) ${label('?via')} }`,
      );
    }
  const edition = EDITION_PROPERTIES.filter((p) => properties.includes(p));
  if (edition.length > 0)
    for (const side of ['from', 'to'] as const) {
      const [series, other] = side === 'from' ? [f, t] : [t, f];
      const [a, b] = side === 'from' ? ['?ev', t] : [f, '?ev'];
      // The other item's fact is about an edition of `series`, or about part of one.
      parts.push(
        `{ VALUES ?p { ${edition.map((p) => `wdt:${p}`).join(' ')} } ` +
          `{ ${a} ?p ${b} . BIND("forward" AS ?dir) } UNION { ${b} ?p ${a} . BIND("reverse" AS ?dir) } ` +
          `?ev wdt:P361? ?ed . ${editionOf(series)} BIND("${side}" AS ?side) BIND("edition" AS ?kind) ${label('?ev')} ${label('?ed')} }`,
      );
      // The other item is itself an edition of `series`, or part of one (2014 FIFA World Cup → FIFA World Cup).
      parts.push(
        `{ ${other} wdt:P361? ?ed . ${editionOf(series)} BIND(${other} AS ?ev) BIND("${side}" AS ?side) BIND("edition" AS ?kind) ` +
          `BIND("${side === 'to' ? 'forward' : 'reverse'}" AS ?dir) ${label('?ev')} ${label('?ed')} }`,
      );
    }
  return (
    'SELECT DISTINCT ?kind ?p ?dir ?side ?rel ?via ?viaLabel ?ev ?evLabel ?ed ?edLabel WHERE { hint:Query hint:optimizer "None" . ' +
    `${parts.join(' UNION ')} }`
  );
}

type SparqlVar = 'kind' | 'p' | 'dir' | 'side' | 'rel' | 'via' | 'viaLabel' | 'ev' | 'evLabel' | 'ed' | 'edLabel';
export interface SparqlResponse {
  results: { bindings: Partial<Record<SparqlVar, { value: string }>>[] };
}

interface SearchResponse {
  search?: { id: string; label?: string; description?: string; display?: { label?: { value: string } } }[];
}

/** What Wikidata records between two items in any property, approved or not: for the check log. */
export interface LinkDiagnosis {
  /** Statements directly between the two, any property, any rank. */
  statements: { direction: 'forward' | 'reverse'; property: string; propertyLabel: string; rank: string }[];
  /** Two-step paths `a —p1→ mid —p2→ b` (forward: from → to; reverse: to → from). A sample, not all. */
  twoStep: {
    direction: 'forward' | 'reverse';
    first: { property: string; label: string };
    mid: { id: EntityId; label: string };
    second: { property: string; label: string };
  }[];
}

/** The diagnosis query: direct statements in any property and rank, then a few two-step paths each way. */
export function diagnosisQuery(from: EntityId, to: EntityId, sample = 8): string {
  if (!QID.test(from) || !QID.test(to)) throw new Error(`Not a Wikidata ID: ${from} / ${to}`);
  const direct = (a: string, b: string, dir: string) =>
    `{ wd:${a} ?claim ?st . ?st ?ps wd:${b} . ?prop wikibase:claim ?claim ; wikibase:statementProperty ?ps . ?st wikibase:rank ?rank . BIND("${dir}" AS ?dir) }`;
  const twoStep = (a: string, b: string, dir: string) =>
    `{ SELECT ?prop ?mid ?prop2 ("${dir}" AS ?dir) WHERE { wd:${a} ?d1 ?mid . ?mid ?d2 wd:${b} . ` +
    `?prop wikibase:directClaim ?d1 . ?prop2 wikibase:directClaim ?d2 . } LIMIT ${sample} }`;
  return (
    'SELECT ?dir ?prop ?propLabel ?rank ?mid ?midLabel ?prop2 ?prop2Label WHERE { ' +
    `{ ${direct(from, to, 'forward')} UNION ${direct(to, from, 'reverse')} UNION ${twoStep(from, to, 'forward')} UNION ${twoStep(to, from, 'reverse')} } ` +
    'SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'
  );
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
    this.timeoutMs = options.timeoutMs ?? 8000; // the query service is sometimes slow for a few seconds
  }

  /** Whether a link lookup for this pair is already cached (answered or in flight) this session. */
  hasLinks(from: EntityId, to: EntityId): boolean {
    return this.linkCache.has(`${from}|${to}`);
  }

  /** All approved facts linking `from` and `to`, best first. Throws WikidataUnavailableError on network trouble. */
  findLinks(from: EntityId, to: EntityId): Promise<WikidataLink[]> {
    const key = `${from}|${to}`;
    let pending = this.linkCache.get(key);
    if (!pending) {
      pending = this.sparql<SparqlResponse>(linkQuery(from, to)).then(parseLinks);
      pending.catch(() => this.linkCache.delete(key)); // don't cache failures
      this.linkCache.set(key, pending);
    }
    return pending;
  }

  /**
   * Why didn't these link? Everything Wikidata records between them, approved or not. Not cached and
   * never used for play: the check log calls it after a dead end, when the log is switched on.
   */
  async diagnose(from: EntityId, to: EntityId): Promise<LinkDiagnosis> {
    type B = Partial<Record<'dir' | 'prop' | 'propLabel' | 'rank' | 'mid' | 'midLabel' | 'prop2' | 'prop2Label', { value: string }>>;
    const json = await this.sparql<{ results: { bindings: B[] } }>(diagnosisQuery(from, to));
    const last = (v?: { value: string }) => v?.value.split('/').pop() ?? '';
    const out: LinkDiagnosis = { statements: [], twoStep: [] };
    for (const b of json.results.bindings) {
      const direction = b.dir?.value === 'reverse' ? 'reverse' : 'forward';
      const property = last(b.prop);
      if (b.mid)
        out.twoStep.push({
          direction,
          first: { property, label: b.propLabel?.value ?? property },
          mid: { id: last(b.mid), label: b.midLabel?.value ?? last(b.mid) },
          second: { property: last(b.prop2), label: b.prop2Label?.value ?? last(b.prop2) },
        });
      else
        out.statements.push({
          direction,
          property,
          propertyLabel: b.propLabel?.value ?? property,
          rank: (b.rank?.value.split('#').pop() ?? '').replace('Rank', '').toLowerCase(),
        });
    }
    return out;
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

  /**
   * Runs a SPARQL query. Sent as a POST form, not in the address: the link query is about 10,000
   * characters once encoded, and Wikimedia's front servers turn away addresses that long with a bare
   * "503" before the query service ever sees them. (A form POST needs no CORS preflight.)
   */
  private sparql<T>(query: string): Promise<T> {
    return this.getJson<T>(WIKIDATA_SPARQL, { Accept: 'application/sparql-results+json' }, new URLSearchParams({ query, format: 'json' }));
  }

  private async getJson<T>(url: string, headers: Record<string, string> = {}, body?: URLSearchParams): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const host = new URL(url).host;
    let res: Response;
    try {
      res = await this.fetchFn(url, { method: body ? 'POST' : 'GET', headers, signal: controller.signal, ...(body ? { body } : {}) });
    } catch (e) {
      clearTimeout(timer);
      if (controller.signal.aborted)
        throw new WikidataUnavailableError(`${host} timed out: no answer within ${this.timeoutMs / 1000} s`, 'timeout');
      // Browsers say little here on purpose ("Failed to fetch"): offline, blocked by an extension or firewall, DNS, CORS.
      throw new WikidataUnavailableError(`could not reach ${host}: ${e instanceof Error ? e.message : String(e)}`, 'network');
    }
    try {
      if (!res.ok) {
        const meaning = HTTP_MEANING[res.status];
        const said = errorText(await res.text().catch(() => ''));
        throw new WikidataUnavailableError(
          `${host} answered HTTP ${res.status}${meaning ? ` (${meaning})` : ''}${said ? `. It said: "${said}"` : ''}`,
          'http',
        );
      }
      try {
        return (await res.json()) as T;
      } catch (e) {
        if (controller.signal.aborted)
          throw new WikidataUnavailableError(`${host} timed out while sending its answer (over ${this.timeoutMs / 1000} s)`, 'timeout');
        throw new WikidataUnavailableError(`${host} sent an unreadable answer: ${e instanceof Error ? e.message : String(e)}`, 'bad_reply');
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * The gist of an error reply, for the log. The query service answers with a Java stack trace
 * ("java.util.concurrent.TimeoutException" = the query was too slow); Wikimedia's front servers
 * with an HTML page. Either way, the first meaningful words.
 */
export function errorText(body: string): string {
  const exception = body.match(/\b((?:[a-z]+\.)+\w*(?:Exception|Error)\b[^\n]{0,120})/)?.[1]; // java.util.concurrent.TimeoutException
  if (exception) return exception.trim();
  const text = body
    .replace(/<(style|script|title)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /[a-z]{3}/i.test(text) ? text.slice(0, 160) : '';
}

/** Turns SPARQL bindings into links: direct facts first (by rule order, forward first), then editions, then former states. */
export function parseLinks(json: SparqlResponse): WikidataLink[] {
  const links: WikidataLink[] = [];
  const qid = (v?: { value: string }) => {
    const id = v?.value.split('/').pop() ?? '';
    return QID.test(id) ? id : null;
  };
  for (const b of json.results.bindings) {
    const property = b.p?.value.split('/').pop() ?? '';
    const direction = b.dir?.value;
    const side = b.side?.value;
    if (direction !== 'forward' && direction !== 'reverse') continue;
    const kind = b.kind?.value;
    let link: WikidataLink;
    if (kind === 'former_state') {
      const id = qid(b.via);
      const relation = b.rel?.value as FormerStateRelation;
      if (!id || !FORMER_STATE_RELATIONS.includes(relation) || (side !== 'from' && side !== 'to')) continue;
      if (!FORMER_STATE_PROPERTIES.includes(property)) continue;
      link = { property, direction, via: { kind, side, id, label: b.viaLabel?.value ?? id, relation } };
    } else if (kind === 'edition') {
      const [ev, ed] = [qid(b.ev), qid(b.ed)];
      const relation = b.rel?.value as EditionRelation;
      if (!ev || !ed || !EDITION_RELATIONS.includes(relation) || (side !== 'from' && side !== 'to')) continue;
      const statement = !!b.p;
      if (statement && !EDITION_PROPERTIES.includes(property)) continue;
      link = {
        property: statement ? property : relation,
        direction,
        via: {
          kind,
          side,
          statement,
          event: { id: ev, label: b.evLabel?.value ?? ev },
          edition: { id: ed, label: b.edLabel?.value ?? ed },
          relation,
        },
      };
    } else {
      if (!ALLOWED_PROPERTY_IDS.includes(property)) continue;
      link = { property, direction };
    }
    if (links.some((l) => JSON.stringify(l) === JSON.stringify(link))) continue;
    links.push(link);
  }
  const group = (l: WikidataLink) => (l.via?.kind === 'edition' ? 1000 : l.via ? 2000 : 0);
  const rank = (l: WikidataLink) =>
    group(l) + Math.max(0, ALLOWED_PROPERTY_IDS.indexOf(l.property)) * 2 + (l.direction === 'forward' ? 0 : 1);
  return links.sort((a, b) => rank(a) - rank(b));
}
