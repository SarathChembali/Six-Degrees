import { describe, expect, it, vi } from 'vitest';
import { EntityDirectory } from '../../src/core/directory';
import { buildGraphData } from '../../src/core/dataset';
import { Graph } from '../../src/core/graph';
import { ALLOWED_PROPERTY_IDS, explain, phrase } from '../../src/core/wikidataRules';
import { edgeFromLink, WikidataChecker } from '../../src/services/linkCheckers';
import { errorText, WikidataClient, linkQuery, parseLinks } from '../../src/services/wikidataClient';
import multiple from '../fixtures/wikidata/sparql-multiple.json';
import empty from '../fixtures/wikidata/sparql-empty.json';
import ronaldoRealMadrid from '../fixtures/wikidata/sparql-ronaldo-realmadrid.json';
import searchTachycardia from '../fixtures/wikidata/search-tachycardia.json';

const RONALDO = 'Q11571';
const REAL_MADRID = 'Q8682';
const HUMAN = 'Q5';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function fakeFetch(body: unknown, status = 200) {
  return vi.fn<typeof fetch>(async () => jsonResponse(body, status));
}

function setup(fetchFn: typeof fetch) {
  const { data } = buildGraphData({
    entities: [
      { id: RONALDO, name: 'Cristiano Ronaldo', category: 'person', description: '' },
      { id: REAL_MADRID, name: 'Real Madrid CF', category: 'sports_team', description: '' },
    ],
    relationships: [],
    blocked: [HUMAN],
  });
  const graph = new Graph(data!);
  const directory = new EntityDirectory(graph);
  const client = new WikidataClient({ fetch: fetchFn, timeoutMs: 50 });
  return { graph, directory, client, checker: new WikidataChecker(client, graph, directory) };
}

describe('wikidataRules', () => {
  it('excludes over-broad properties', () => {
    for (const p of ['P31', 'P279', 'P21', 'P106', 'P1412', 'P30']) expect(ALLOWED_PROPERTY_IDS).not.toContain(p);
  });

  it('links things Wikidata says are the same, like Roman and Greek gods', () => {
    expect(explain('P460', 'forward', 'Mars', 'Ares')!.explanation).toBe('Mars is identified with Ares.');
    expect(explain('P460', 'reverse', 'Mars', 'Ares')!.explanation).toBe('Ares is identified with Mars.');
  });

  it('words facts about creative works', () => {
    expect(explain('P921', 'forward', 'Troy', 'the Trojan War')!.explanation).toBe('Troy is about the Trojan War.');
    expect(explain('P840', 'reverse', 'Troy', 'Ancient Greece')!.explanation).toBe('Troy is set in Ancient Greece.');
    expect(explain('P674', 'forward', 'the Iliad', 'Achilles')!.explanation).toBe('Achilles is a character in the Iliad.');
    expect(explain('P272', 'reverse', 'Troy', 'Warner Bros.')!.explanation).toBe('Warner Bros. produced Troy.');
  });

  it('does not double the full stop after a name that ends in one', () => {
    expect(explain('P54', 'forward', 'Neymar', 'Paris Saint-Germain F.C.')!.explanation).toBe('Neymar played for Paris Saint-Germain F.C.');
  });

  it('explains a statement read in either direction', () => {
    expect(explain('P54', 'forward', 'Cristiano Ronaldo', 'Real Madrid CF')!.explanation).toBe(
      'Cristiano Ronaldo played for Real Madrid CF.',
    );
    expect(explain('P54', 'reverse', 'Cristiano Ronaldo', 'Real Madrid CF')!.explanation).toBe(
      "Real Madrid CF's players have included Cristiano Ronaldo.",
    );
    expect(explain('P31', 'forward', 'a', 'b')).toBeNull();
  });
});

describe('linkQuery / parseLinks', () => {
  it('builds a query that checks both directions for approved properties only', () => {
    const q = linkQuery(RONALDO, REAL_MADRID);
    expect(q).toContain(`wd:${RONALDO} ?claim ?st . ?st ?ps wd:${REAL_MADRID}`);
    expect(q).toContain(`wd:${REAL_MADRID} ?claim ?st . ?st ?ps wd:${RONALDO}`);
    expect(q).toContain('(wdt:P54 p:P54 ps:P54)');
    expect(q).not.toContain('(wdt:P31 p:P31'); // "instance of" is never a link (it's only used to recognise former states)
  });

  it('also follows chains of "located in" (P131) in both directions', () => {
    const q = linkQuery('Q18125', 'Q21');
    // Spelled out from the smaller place upward, never "everything located in the country".
    expect(q).toContain('wd:Q18125 wdt:P131 ?up1 . ?up1 wdt:P131 wd:Q21 .');
    expect(q).toContain('wd:Q18125 wdt:P131 ?up1 . ?up1 wdt:P131 ?up2 . ?up2 wdt:P131 ?up3 . ?up3 wdt:P131 ?up4 . ?up4 wdt:P131 wd:Q21 .');
    expect(q).toContain('wd:Q21 wdt:P131 ?up1 . ?up1 wdt:P131 wd:Q18125 .');
    expect(q).toContain('hint:Query hint:optimizer "None"');
    expect(q).not.toContain('P131+');
    expect(linkQuery('Q1', 'Q2', ['P54'])).not.toContain('P131');
  });

  it('counts every statement Wikidata does not mark deprecated, not only the preferred one', () => {
    // Auschwitz's preferred country is Poland; "Nazi Germany" is an ordinary statement and still true.
    const q = linkQuery('Q7318', 'Q7341');
    expect(q).toContain('FILTER NOT EXISTS { ?st wikibase:rank wikibase:DeprecatedRank }');
    // …but a hedged one ("de facto", "allegedly") only when it is the preferred statement.
    expect(q).toContain('FILTER(EXISTS { ?st a wikibase:BestRank } || NOT EXISTS { ?st pq:P5102|pq:P1480 ?hedge })');
  });

  it("also asks about each side's former states, for taking part in things only", () => {
    const q = linkQuery('Q183', 'Q362');
    expect(q).toContain('?via wdt:P3842 wd:Q183 .');
    expect(q).toContain('wd:Q183 wdt:P1365 ?via .');
    expect(q).toContain('?via wdt:P1366 wd:Q362 .');
    expect(q).toContain('VALUES ?p { wdt:P1344 wdt:P710 wdt:P1923 wdt:P463 }');
    expect(linkQuery('Q1', 'Q2', ['P54'])).not.toContain('?via wdt:');
  });

  it('reads a fact through a former state', () => {
    const json = {
      results: {
        bindings: [
          {
            p: { value: 'http://www.wikidata.org/prop/direct/P710' },
            dir: { value: 'reverse' },
            kind: { value: 'former_state' },
            via: { value: 'http://www.wikidata.org/entity/Q7318' },
            viaLabel: { value: 'Nazi Germany' },
            rel: { value: 'P3842' },
            side: { value: 'from' },
          },
          // A former-state fact on a property that isn't allowed one is ignored.
          {
            p: { value: 'http://www.wikidata.org/prop/direct/P17' },
            dir: { value: 'forward' },
            kind: { value: 'former_state' },
            via: { value: 'http://www.wikidata.org/entity/Q7318' },
            rel: { value: 'P3842' },
            side: { value: 'from' },
          },
          { p: { value: 'http://www.wikidata.org/prop/direct/P47' }, dir: { value: 'forward' } },
        ],
      },
    };
    expect(parseLinks(json)).toEqual([
      { property: 'P47', direction: 'forward' },
      {
        property: 'P710',
        direction: 'reverse',
        via: { kind: 'former_state', id: 'Q7318', label: 'Nazi Germany', relation: 'P3842', side: 'from' },
      },
    ]);
  });

  it('reports a fact found both directly and through a chain only once', () => {
    const p131 = { p: { value: 'http://www.wikidata.org/prop/direct/P131' }, dir: { value: 'forward' } };
    expect(parseLinks({ results: { bindings: [p131, p131] } })).toEqual([{ property: 'P131', direction: 'forward' }]);
  });

  it('rejects anything that is not a Wikidata ID (no query injection)', () => {
    expect(() => linkQuery('Q1 } DELETE', 'Q2')).toThrow();
  });

  it('drops unapproved properties and orders by rule priority, forward first', () => {
    expect(parseLinks(multiple)).toEqual([
      { property: 'P27', direction: 'forward' },
      { property: 'P19', direction: 'reverse' },
    ]);
  });
});

describe('editions of recurring events', () => {
  const FEDERER = 'Q1426';
  const WIMBLEDON = 'Q41520';
  const names: Record<string, string> = { [FEDERER]: 'Roger Federer', [WIMBLEDON]: 'the Wimbledon Championships', Q79859: '2014 FIFA World Cup', Q19317: 'the FIFA World Cup' };
  const phrase = (id: string) => names[id] ?? id;
  const entity = (id: string) => ({ value: `http://www.wikidata.org/entity/${id}` });
  // What Wikidata returns for Federer → Wimbledon: he won the 2003 men's singles, part of the 2003 edition.
  const federerWimbledon = {
    results: {
      bindings: [
        {
          kind: { value: 'edition' },
          p: { value: 'http://www.wikidata.org/prop/direct/P2522' },
          dir: { value: 'forward' },
          side: { value: 'to' },
          rel: { value: 'P31' },
          ev: entity('Q378627'),
          evLabel: { value: "2003 Wimbledon Championships – men's singles" },
          ed: entity('Q832484'),
          edLabel: { value: '2003 Wimbledon Championships' },
        },
      ],
    },
  };

  it('asks whether the other item is about an edition of the event, starting from its own statements', () => {
    const q = linkQuery(FEDERER, WIMBLEDON);
    expect(q).toContain(`{ wd:${FEDERER} ?p ?ev . BIND("forward" AS ?dir) }`);
    expect(q).toContain('?ev wdt:P361? ?ed .');
    expect(q).toContain(`?ed wdt:P3450 wd:${WIMBLEDON} .`);
    expect(q).toContain(`?ed wdt:P31 wd:${WIMBLEDON} . FILTER EXISTS { ?ed wdt:P155|wdt:P156 ?neighbour }`);
    // Never "every edition of" anything: no pattern lists editions before the statement narrows them down.
    expect(q).not.toContain(`{ ?ed wdt:P31 wd:${WIMBLEDON} . FILTER EXISTS { ?ed wdt:P155|wdt:P156 ?neighbour } BIND("P31" AS ?rel) } UNION { ?ev`);
  });

  it('explains a win at an edition, whichever way the player goes', () => {
    const [link] = parseLinks(federerWimbledon);
    expect(edgeFromLink(FEDERER, WIMBLEDON, link!, phrase)).toMatchObject({
      explanation:
        "Roger Federer won 2003 Wimbledon Championships – men's singles. That was part of 2003 Wimbledon Championships, an edition of the Wimbledon Championships.",
      reference: `https://www.wikidata.org/wiki/${FEDERER}#P2522`,
    });
    const reversed = { ...link!, direction: 'reverse' as const, via: { ...link!.via!, side: 'from' as const } };
    expect(edgeFromLink(WIMBLEDON, FEDERER, reversed, phrase)!.explanation).toMatch(/^Roger Federer won 2003 Wimbledon/);
  });

  it('links an edition to its event directly', () => {
    const [link] = parseLinks({
      results: {
        bindings: [
          { kind: { value: 'edition' }, dir: { value: 'forward' }, side: { value: 'to' }, rel: { value: 'P3450' }, ev: entity('Q79859'), ed: entity('Q79859') },
        ],
      },
    });
    expect(link).toMatchObject({ property: 'P3450', via: { statement: false } });
    expect(edgeFromLink('Q79859', 'Q19317', link!, phrase)!.explanation).toBe('2014 FIFA World Cup is an edition of the FIFA World Cup.');
  });

  it('ranks direct facts before editions', () => {
    const direct = { p: { value: 'http://www.wikidata.org/prop/direct/P1344' }, dir: { value: 'forward' } };
    const links = parseLinks({ results: { bindings: [...federerWimbledon.results.bindings, direct] } });
    expect(links.map((l) => l.via?.kind ?? 'direct')).toEqual(['direct', 'edition']);
  });
});

describe('WikidataClient', () => {
  it('sends the link query as a POST form: it is too long for an address', async () => {
    const f = fakeFetch(ronaldoRealMadrid);
    await setup(f).client.findLinks(RONALDO, REAL_MADRID);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://query.wikidata.org/sparql');
    expect(init?.method).toBe('POST');
    expect((init?.body as URLSearchParams).get('query')).toBe(linkQuery(RONALDO, REAL_MADRID));
    expect(linkQuery(RONALDO, REAL_MADRID).length).toBeGreaterThan(4000); // why: see WikidataClient.sparql
  });

  it('pulls the gist out of an error reply', () => {
    expect(errorText('java.util.concurrent.ExecutionException: java.util.concurrent.TimeoutException\n\tat java...')).toBe(
      'java.util.concurrent.ExecutionException: java.util.concurrent.TimeoutException',
    );
    expect(errorText('<!DOCTYPE html><title>Wikimedia Error</title><style>* {}</style><p>Our servers are currently under maintenance.</p>')).toBe(
      'Our servers are currently under maintenance.',
    );
    expect(errorText('{}')).toBe('');
  });

  it('caches link lookups', async () => {
    const f = fakeFetch(ronaldoRealMadrid);
    const { client } = setup(f);
    await client.findLinks(REAL_MADRID, RONALDO);
    await client.findLinks(REAL_MADRID, RONALDO);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const f = fakeFetch({}, 429);
    const { client } = setup(f);
    await expect(client.findLinks(RONALDO, REAL_MADRID)).rejects.toThrow();
    await expect(client.findLinks(RONALDO, REAL_MADRID)).rejects.toThrow();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('maps search results', async () => {
    const f = fakeFetch(searchTachycardia);
    const { client } = setup(f);
    expect(await client.search('tachycardia')).toEqual([
      { id: 'Q207166', label: 'tachycardia', description: 'heart rate that exceeds the normal resting rate' },
    ]);
    const url = String(f.mock.calls[0]![0]);
    expect(url).toContain('action=wbsearchentities');
    expect(url).toContain('origin=*');
  });

  it('skips the network for one-character queries', async () => {
    const f = fakeFetch(searchTachycardia);
    const { client } = setup(f);
    expect(await client.search('t')).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('WikidataChecker', () => {
  it('accepts a reverse-direction fact with reverse wording', async () => {
    const { checker } = setup(fakeFetch(ronaldoRealMadrid));
    const r = await checker.check(REAL_MADRID, RONALDO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.edge).toMatchObject({
      from: REAL_MADRID,
      to: RONALDO,
      source: 'wikidata',
      wikidataProperty: 'P54',
      type: 'player',
      explanation: "Real Madrid CF's players have included Cristiano Ronaldo.",
    });
    expect(r.edge.reference).toBe(`https://www.wikidata.org/wiki/${RONALDO}#P54`);
  });

  it('explains a link through a former state, in both directions of play', async () => {
    const wwii = {
      results: {
        bindings: [
          {
            p: { value: 'http://www.wikidata.org/prop/direct/P710' },
            dir: { value: 'reverse' },
            kind: { value: 'former_state' },
            via: { value: 'http://www.wikidata.org/entity/Q7318' },
            viaLabel: { value: 'Nazi Germany' },
            rel: { value: 'P3842' },
            side: { value: 'from' },
          },
        ],
      },
    };
    const { checker, directory } = setup(fakeFetch(wwii));
    directory.add({ id: 'Q183', name: 'Germany', aliases: [], category: 'place', description: '', hub: false });
    directory.add({ id: 'Q362', name: 'World War II', aliases: [], category: 'event', description: '', hub: false });
    const r = await checker.check('Q183', 'Q362');
    expect(r.ok && r.edge).toMatchObject({
      from: 'Q183',
      to: 'Q362',
      explanation: 'Nazi Germany took part in World War II. Nazi Germany covered land that is now part of Germany.',
      reference: 'https://www.wikidata.org/wiki/Q362#P710',
    });
  });

  it('uses names of live entities picked from search', async () => {
    const { checker, directory } = setup(fakeFetch(ronaldoRealMadrid));
    directory.add({ id: 'Q999', name: 'Tachycardia', aliases: [], category: 'other', description: '', hub: false });
    expect(directory.name('Q999')).toBe('Tachycardia');
    const r = await checker.check('Q999', RONALDO);
    expect(r.ok && r.edge.explanation).toContain('Tachycardia');
  });

  it('returns NO_RELATIONSHIP when Wikidata has no approved fact', async () => {
    const { checker } = setup(fakeFetch(empty));
    expect(await checker.check(RONALDO, 'Q405')).toMatchObject({ ok: false, reason: 'NO_RELATIONSHIP' });
  });

  it('returns TOO_BROAD for blocked items without calling Wikidata', async () => {
    const f = fakeFetch(ronaldoRealMadrid);
    const { checker } = setup(f);
    expect(await checker.check(RONALDO, HUMAN)).toMatchObject({ ok: false, reason: 'TOO_BROAD' });
    expect(f).not.toHaveBeenCalled();
  });

  it('says in the trace exactly why Wikidata could not answer', async () => {
    const limited = await setup(fakeFetch({}, 429)).checker.check(RONALDO, REAL_MADRID);
    expect(limited.trace?.[0]?.problem).toBe('query.wikidata.org answered HTTP 429 (too many requests: Wikidata is rate-limiting this browser)');
    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const slow = await setup(hanging).checker.check(RONALDO, REAL_MADRID);
    expect(slow.trace?.[0]?.problem).toBe('query.wikidata.org timed out: no answer within 0.05 s');
    const offline: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect((await setup(offline).checker.check(RONALDO, REAL_MADRID)).trace?.[0]?.problem).toBe(
      'could not reach query.wikidata.org: Failed to fetch',
    );
  });

  it('records what it found and how long it took', async () => {
    const r = await setup(fakeFetch(ronaldoRealMadrid)).checker.check(REAL_MADRID, RONALDO);
    expect(r.trace?.[0]).toMatchObject({ checker: 'wikidata', outcome: 'linked', cached: false });
    expect(r.trace?.[0]?.found?.[0]).toBe("Real Madrid CF's players have included Cristiano Ronaldo.");
    expect(r.trace?.[0]?.queryUrl).toMatch(/^https:\/\/query\.wikidata\.org\/#SELECT/);
  });

  it('returns UNAVAILABLE on HTTP errors and timeouts (never a strike)', async () => {
    expect(await setup(fakeFetch({}, 429)).checker.check(RONALDO, REAL_MADRID)).toMatchObject({ ok: false, reason: 'UNAVAILABLE' });

    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    expect(await setup(hanging).checker.check(RONALDO, REAL_MADRID)).toMatchObject({ ok: false, reason: 'UNAVAILABLE' });
  });

  it('curated entities keep their curated data over live entries', () => {
    const { directory } = setup(fakeFetch(empty));
    directory.add({ id: RONALDO, name: 'Somebody else', aliases: [], category: 'other', description: '', hub: false });
    expect(directory.name(RONALDO)).toBe('Cristiano Ronaldo');
  });
});

describe('sentence phrasing', () => {
  it('adds "the" where an entity needs it and capitalises the sentence', () => {
    expect(explain('P27', 'forward', 'David Beckham', phrase({ name: 'United Kingdom', the: true }))!.explanation).toBe(
      'David Beckham is a citizen of the United Kingdom.',
    );
    expect(explain('P27', 'reverse', 'David Beckham', phrase({ name: 'United Kingdom', the: true }))!.explanation).toBe(
      'The United Kingdom is the home country of David Beckham.',
    );
  });
});

describe('WikidataClient.image', () => {
  const TACHY = 'Q1145218';
  const claims = { entities: { [TACHY]: { claims: { P18: [{ mainsnak: { datavalue: { value: 'Sinus tachycardia ECG.svg' } } }] } } } };
  const commons = {
    query: {
      pages: [
        {
          imageinfo: [
            {
              thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Sinus.svg/330px-Sinus.svg.png?utm_source=x',
              descriptionurl: 'https://commons.wikimedia.org/wiki/File:Sinus_tachycardia_ECG.svg',
              extmetadata: { Artist: { value: '<a href="x">Jane&nbsp;Doe</a>' }, LicenseShortName: { value: 'CC BY-SA 3.0' } },
            },
          ],
        },
      ],
    },
  };

  it('finds the photo on Wikidata, then its thumbnail and credit on Commons', async () => {
    const f = vi.fn<typeof fetch>(async (url) => jsonResponse(String(url).includes('wikidata.org') ? claims : commons));
    const { client } = setup(f);
    expect(await client.image(TACHY)).toEqual({
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Sinus.svg/330px-Sinus.svg.png',
      page: 'https://commons.wikimedia.org/wiki/File:Sinus_tachycardia_ECG.svg',
      credit: 'Jane Doe',
      license: 'CC BY-SA 3.0',
      kind: 'photo',
    });
    await client.image(TACHY);
    expect(f).toHaveBeenCalledTimes(2); // cached
  });

  it('returns null, never throws, when there is no picture or Wikimedia is down', async () => {
    expect(await setup(fakeFetch({ entities: { [TACHY]: { claims: {} } } })).client.image(TACHY)).toBeNull();
    expect(await setup(fakeFetch({}, 503)).client.image(TACHY)).toBeNull();
  });
});
