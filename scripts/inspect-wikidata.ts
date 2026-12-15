/**
 * Debugging aid: what does Wikidata say about these items, and does the live check link them?
 *
 *   npm run inspect -- Q7318 Q183 Q7341
 *
 * Prints each item's statements that point at other items (with labels), then runs the game's
 * own live-check query for every pair and reports what it finds and how long it takes.
 * Also runnable from GitHub: Actions → Inspect Wikidata.
 */
import { linkQuery, parseLinks } from "../src/services/wikidataClient";

const API = "https://www.wikidata.org/w/api.php";
const SPARQL = "https://query.wikidata.org/sparql";
const contact = process.env.WIKIDATA_CONTACT;
const headers = {
  "User-Agent": `SixDegreesInspect/0.1${contact ? ` (${contact})` : ""}`,
  Accept: "application/json",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** GET with retries: Wikimedia answers 429 when busy. */
async function get(url: string, attempt = 1): Promise<Response> {
  const res = await fetch(url, { headers });
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    const wait =
      Number(res.headers.get("retry-after") ?? 0) * 1000 || 3000 * attempt;
    console.warn(`  HTTP ${res.status}, retrying in ${wait / 1000}s…`);
    await sleep(wait);
    return get(url, attempt + 1);
  }
  return res;
}

const ids = process.argv.slice(2).filter((a) => /^Q\d+$/.test(a));
if (ids.length === 0) {
  console.error("Usage: npm run inspect -- Q7318 Q183");
  process.exit(1);
}

type Snak = { datavalue?: { value?: unknown } };
type Claims = Record<
  string,
  {
    rank?: string;
    mainsnak: { datavalue?: { value?: { id?: string } } };
    qualifiers?: Record<string, Snak[]>;
  }[]
>;
const json = (await (
  await get(
    `${API}?action=wbgetentities&ids=${ids.join("|")}&props=claims|labels&languages=en&format=json`,
  )
).json()) as {
  entities: Record<
    string,
    { labels?: { en?: { value: string } }; claims?: Claims }
  >;
};

const targets = new Set<string>();
for (const e of Object.values(json.entities))
  for (const cs of Object.values(e.claims ?? {}))
    for (const c of cs) {
      if (c.mainsnak.datavalue?.value?.id)
        targets.add(c.mainsnak.datavalue.value.id);
      for (const snaks of Object.values(c.qualifiers ?? {}))
        for (const sn of snaks) {
          const v = sn.datavalue?.value as { id?: string } | undefined;
          if (v?.id) targets.add(v.id);
        }
    }
const labelIds = [...targets, ...Object.keys(json.entities)];
const labels = new Map<string, string>();
for (let i = 0; i < labelIds.length; i += 50) {
  const l = (await (
    await get(
      `${API}?action=wbgetentities&ids=${labelIds.slice(i, i + 50).join("|")}&props=labels&languages=en|mul&format=json`,
    )
  ).json()) as {
    entities: Record<string, { labels?: Record<string, { value: string }> }>;
  };
  for (const [id, e] of Object.entries(l.entities))
    labels.set(id, e.labels?.en?.value ?? e.labels?.mul?.value ?? id);
  await sleep(1000);
}
const name = (id: string) => `${labels.get(id) ?? id} (${id})`;

for (const [id, e] of Object.entries(json.entities)) {
  console.log(`\n== ${name(id)}`);
  for (const [p, cs] of Object.entries(e.claims ?? {})) {
    // Rank matters: the live check's wdt: only sees best-rank statements. ★ preferred, ✗ deprecated.
    const mark = (rank?: string) =>
      rank === "preferred" ? "★" : rank === "deprecated" ? "✗" : "";
    const vals = cs
      .filter((c) => c.mainsnak.datavalue?.value?.id)
      .map((c) => ({ id: c.mainsnak.datavalue!.value!.id!, rank: c.rank }));
    if (vals.length === 0) continue;
    const shown = vals
      .slice(0, 15)
      .map((v) => mark(v.rank) + name(v.id))
      .join(", ");
    console.log(
      `  ${p.padEnd(6)} ${shown}${vals.length > 15 ? ` … (+${vals.length - 15})` : ""}`,
    );
    // Statements between two of the inspected items: show their qualifiers too.
    for (const c of cs) {
      const target = c.mainsnak.datavalue?.value?.id;
      if (!target || !ids.includes(target)) continue;
      const qs = Object.entries(c.qualifiers ?? {}).map(
        ([q, snaks]) =>
          `${q}=${snaks
            .map((sn) => {
              const v = sn.datavalue?.value as
                | { id?: string; time?: string }
                | string
                | undefined;
              return typeof v === "string"
                ? v
                : v?.id
                  ? name(v.id)
                  : (v?.time ?? JSON.stringify(v));
            })
            .join("|")}`,
      );
      console.log(
        `         ↳ ${p} ${name(target)} [${c.rank}] ${qs.join("; ") || "no qualifiers"}`,
      );
    }
  }
}

console.log("\n== Live check (the game’s own query)");
// One attempt per pair, so the timing is real: no silent retries here.
async function once(
  url: string,
): Promise<{ status: number; ms: number; body: string }> {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(70_000),
    });
    return {
      status: res.status,
      ms: Date.now() - started,
      body: await res.text(),
    };
  } catch (e) {
    return {
      status: 0,
      ms: Date.now() - started,
      body: e instanceof Error ? e.message : String(e),
    };
  }
}
const sparqlUrl = (q: string) =>
  `${SPARQL}?format=json&query=${encodeURIComponent(q)}`;
// Health check first: if even this fails, the query service is down, not our query.
const health = await once(sparqlUrl("SELECT ?x WHERE { wd:Q42 wdt:P31 ?x }"));
console.log(
  `  health check (trivial query): HTTP ${health.status} in ${health.ms} ms${health.status === 200 ? "" : ` — ${health.body.slice(0, 300)}`}`,
);
console.log(
  `  query length: ${sparqlUrl(linkQuery(ids[0]!, ids[1] ?? ids[0]!)).length} characters in the URL`,
);
for (let i = 0; i < ids.length; i++)
  for (let j = i + 1; j < ids.length; j++) {
    const [a, b] = [ids[i]!, ids[j]!];
    const r = await once(sparqlUrl(linkQuery(a, b)));
    let outcome: string;
    if (r.status === 200) {
      const found = parseLinks(
        JSON.parse(r.body) as Parameters<typeof parseLinks>[0],
      );
      outcome =
        found
          .map(
            (l) =>
              `${l.property} ${l.direction}${l.via ? ` via ${l.via.kind}` : ""}`,
          )
          .join(", ") || "no link";
    } else {
      // Wikidata's own error text: a Java exception name usually says it (TimeoutException = too slow).
      const why =
        r.body.match(/(\w+(Exception|Error)[^\n]{0,160})/)?.[1] ??
        r.body.slice(0, 200).replace(/\s+/g, " ");
      outcome = `FAILED — ${why}`;
    }
    console.log(
      `  ${name(a)} ↔ ${name(b)}: HTTP ${r.status} in ${r.ms} ms → ${outcome}`,
    );
    await sleep(r.status === 429 ? 30_000 : 500);
  }
