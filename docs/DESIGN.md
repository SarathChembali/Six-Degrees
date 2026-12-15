# Six Degrees: Design Document (HLD + LLD)

> **Status:** Draft for review
> **Scope:** Phases 1–5 from the project brief. Build order: Phase 1 first.
> **Cost target:** $0/month until usage forces an upgrade (see §3).

---

## 0. TL;DR

- **The game is a static website.** A curated graph (~300 well-known entities) ships to the browser as one small JSON file. It supplies puzzle start/end pairs, hints and the "par" path length. All gameplay logic runs in the browser.
- **Any true connection counts, not just ones in our file (Phase 2+).** When a guess isn't in the curated graph, the browser checks it live against **Wikidata**, Wikipedia's free structured database (§9.2). This means players aren't punished for knowing a real fact we didn't include.
- **Hosting:** Cloudflare Pages, free tier.
- **Backend only for social features (Phase 4):** Supabase free tier (Postgres + anonymous auth) for leaderboards and stats.
- **Daily puzzles** come from a schedule file generated ahead of time. Everyone gets the same puzzle for the same UTC date. No server is needed for this either.
- **Code layout:** pure TypeScript `core/` (graph, rules, scoring) with no React imports, plus a thin React `ui/` layer on top. Unit tests run against `core/`.

---

# Part 1: High-Level Design (HLD)

## 1. Architecture overview

```mermaid
flowchart LR
    subgraph Browser["Player's browser"]
        UI["React UI<br/>(screens, animations)"]
        CORE["Game core (pure TS)<br/>graph · BFS · validation · scoring · daily"]
        LS[("localStorage<br/>progress, stats, streak")]
        UI --> CORE
        UI <--> LS
    end

    subgraph CF["Cloudflare Pages (free)"]
        STATIC["index.html, JS bundle<br/>graph.json, puzzles.json"]
    end

    subgraph WD["Wikidata API (free, no key) · Phase 2+"]
        WAPI["entity facts + search"]
    end

    subgraph SB["Supabase (free) · Phase 4+"]
        AUTH["Anonymous auth"]
        DB[("Postgres<br/>results, profiles")]
        RPC["submit_result()<br/>server-side path check"]
    end

    Browser -- "load once (CDN cached)" --> STATIC
    UI -. "guess not in curated graph → live check" .-> WAPI
    UI -. "Phase 4: submit / read leaderboard" .-> RPC
    RPC --> DB
    UI -.-> AUTH
```

**How it fits together:**

| Concern | Where it lives | Why |
|---|---|---|
| Curated graph (puzzles, hints, par) | Static JSON on the CDN | Small (well under 100 KB gzipped), changes rarely, costs nothing to serve |
| Checking a guess | Browser: curated graph first, then live Wikidata | Instant for known links; fair for everything else; $0 |
| Gameplay rules | Browser (`core/`) | Instant feedback, $0 |
| Daily puzzle choice | `puzzles.json` + today's UTC date | Same for everyone, no server |
| Personal progress / streaks | `localStorage` | No accounts needed (Principle #2) |
| Leaderboards, friends, history | Supabase (Phase 4) | Only feature that needs shared state |

## 2. Phase-by-phase architecture

| Phase | What's added | Infra needed | Cost |
|---|---|---|---|
| 1. Prototype | Game screen, search, validation, BFS, completion screen | Local dev only (`vite dev`) | $0 |
| 2. Polish + open world | Animations, graph view, timer, scoring, hints, difficulty, **live Wikidata checking**, **Wikidata search in the search box** | Cloudflare Pages deploy + Wikidata API | $0 |
| 3. Daily | Daily schedule, persisted daily progress, share card | Same | $0 |
| 4. Backend | Leaderboards, profiles, challenge links, stats, **"best path found today"**, shared cache of verified live links | + Supabase | $0 |
| 5. Expand | Endless, speedrun, bigger graph, user puzzles | Same (maybe lazy-loaded graph chunks) | $0 until thresholds in §3 |

> **Challenge a Friend works without a backend.** The puzzle and the challenger's result go into the URL (§9.4). Supabase only adds persistent history on top.

## 3. Free-tier plan and upgrade triggers

Limits as of writing. **Check the pricing pages before launch, because they change.**

| Service | Free tier gives us | What we use it for | Upgrade when… | Next tier |
|---|---|---|---|---|
| **Cloudflare Pages** | Unlimited static bandwidth & requests, 500 builds/month, commercial use allowed | Hosting the game | Builds > 500/mo (unlikely) or we need Pages Functions > 100k req/day | Workers Paid, ~$5/mo |
| **Supabase** | 500 MB Postgres, 50k monthly active users, 5 GB egress, 500k Edge Function calls. **Project pauses after 7 days of no activity.** | Leaderboards, anonymous profiles, stats | ~40k MAU, DB > 400 MB, egress near 5 GB, or the pausing becomes a problem | Pro, ~$25/mo |
| **Wikidata API** | Free, no API key, public-domain (CC0) data, callable directly from browsers | Live link checks and search for anything outside the curated graph | If traffic gets heavy, add a caching Cloudflare Worker in front (free for 100k req/day) | Workers Paid, ~$5/mo |
| **Cloudflare Web Analytics** | Free, cookieless | Basic traffic numbers | n/a | n/a |
| **Sentry** (optional) | ~5k errors/month | Front-end error tracking | Error volume exceeds quota | Team plan |
| **GitHub + Actions** | Free for public repos, 2,000 min/mo private | CI: lint, test, data validation | Rarely | n/a |

**Why Cloudflare Pages over Vercel:** Vercel's free Hobby plan is for non-commercial use only. If we ever add ads or a paid tier, we'd have to upgrade right away. Cloudflare's free tier allows commercial use and doesn't meter static bandwidth. (Vercel would also work for a pure hobby project, and nothing in the design depends on the host.)

**Keeping Supabase usage low (so free lasts longer):**
- Gameplay never calls Supabase. Only *finishing* a daily puzzle writes one row, and *opening* the leaderboard reads one page.
- Leaderboards read from a small view of the top 100 plus "my rank", never full tables.
- Row estimate: 1 row per player per day × ~100 bytes. **10k daily players ≈ 1 MB/day ≈ 365 MB/year.** Old daily results can be rolled up into per-user stats and pruned after 90 days to stay under 500 MB.
- If the project pauses from inactivity, the game still fully works and only the leaderboard panel shows "unavailable". Once there are daily players, it won't sit idle long enough to pause.

## 4. Key gameplay decisions (ambiguities resolved)

The brief left these open. ✅ = confirmed by you in review.

| # | Question | Proposed decision | Reasoning |
|---|---|---|---|
| G1 | What counts as a "connection"? | **One edge = one connection.** `Ronaldo → Portugal → ESA → Moon` = **3 connections**. | Unambiguous, and it matches BFS distance. |
| G2 ✅ | Does the search box show only valid neighbours? | **No. Search covers *all* entities.** The player has to *know* or *guess* the link. | If we listed only neighbours, the game would be just clicking around. |
| G3 ✅ | What happens on a wrong guess? | The node is rejected with a shake animation and counts as a **strike**. No progress is made. | Matches "invalid = no progress". Strikes cost points. |
| G4 ✅ | Is there a fail state? | **Daily:** 5 strikes = puzzle over (shows the par path). **Endless:** no fail, strikes only reduce score. | Gives the daily some tension without being harsh. |
| G5 | Can players undo? | **Yes**, they can remove the last node. Undo is free, but the timer keeps running. | Encourages exploring. |
| G6 | Can the path revisit a node? | **No.** Revisits are blocked as invalid, but they don't count as a strike. | A cycle is never a better path. |
| G7 | Which direction do edges go? | Edges are **directed** in data. A `bidirectional: true` flag auto-creates the reverse edge with its own wording (`acted_in` ↔ `features_actor`). | Satisfies "don't assume every relationship works both ways". |
| G8 | Can players build from both ends? | **MVP: start → destination only.** | Simpler UI and rules. Could be revisited later. |
| G9 | Hub entities (e.g. "United States", "Earth") make everything 2 hops | In the curated graph, tag them `hub: true` and never use them as **puzzle endpoints**. For live checks, ultra-generic items ("human", "Earth", "English") are on a **blocklist**: picking one shows "too broad" and is **not** a strike. | Keeps puzzles interesting without punishing players. |
| G10 | When does the daily puzzle reset? | **00:00 UTC** for everyone. | Fair and deterministic, the same as Wordle-style games. |
| G11 | What do hints do? | Hint 1 shows the **category** of the next node on a par path. Hint 2 shows its **first letter**. Hint 3 shows the **name**. Each hint costs points. | Gradual help that keeps the player thinking. |
| G12 ✅ | Is there a step limit? | **No hard limit.** Paths can be any length, but every connection beyond par costs points, and every connection beyond **6** costs extra (§9.3). Finishing always scores at least 100. | Never blocks a player who is close; the score does the discouraging. A path can't loop (G6), so it is naturally bounded by the graph size. |
| G13 ✅ | What if the player knows a real link that isn't in our data? | **It still counts.** We check our curated graph first, then **Wikidata** live. Only facts of an approved type count, and over-generic items are blocked (§9.2). | It's fair to players who know things we didn't anticipate, and every link is still explainable. |
| G14 ✅ | What is "optimal" when any link can count? | The curated graph's shortest path becomes the **par**, which is fixed when the puzzle is made. Beating par earns a **"Shortcut found!"** bonus. Phase 4 also shows the **best path any player found today**. | We can't compute true shortest paths over 100M+ Wikidata items. Fixed par keeps scores comparable all day. |

## 5. Daily puzzle pipeline

**Short version:** nobody picks puzzles by hand and nobody edits anything daily. A script picks months of puzzles at once from the graph, and a scheduled GitHub Action tops up the list automatically.

```mermaid
flowchart LR
    G["public/graph.json<br/>(the connection data)"] --> S["generate-puzzles.ts<br/>(script)"]
    S --> P["public/puzzles.json<br/>date → start, end"]
    P --> GIT["commit to main"]
    GIT --> CF["Cloudflare Pages<br/>auto-deploys"]
    CF --> B["Browser reads today's<br/>entry by UTC date"]
    CRON["GitHub Action<br/>1st of every month"] -.runs.-> S
```

**Where puzzles come from.** A puzzle is just a pair of entities from our own graph, plus the BFS distance between them. `generate-puzzles.ts` picks pairs using these rules:

| Rule | Why |
|---|---|
| Start and end are both non-hub entities | Avoids trivial puzzles (G9) |
| Difficulty follows the weekday: Mon–Tue easy (par 3), Wed–Fri medium (par 4), Sat–Sun hard (par 5–7); par 2 is never used | A predictable weekly rhythm |
| Same pair never repeats within 365 days | Freshness |
| Same entity isn't an endpoint twice within 14 days | Variety |
| Seeded PRNG (`seed = hash(date)`) | Re-running gives identical output, so it's reproducible and testable |
| **Append-only:** never changes today's or past entries | Everyone who already played keeps a valid result |

**How it runs.**
1. **Once by hand, at the start:** `npm run puzzles -- --days 365` fills a year. Commit it.
2. **Automatically after that:** a GitHub Action runs on the 1st of each month, extends the schedule so there are always ≥ 90 days ahead, and commits it. Cloudflare redeploys on the push. Cost: a few seconds of free Actions minutes.
3. **Safety net:** if the schedule ever runs out, the browser picks a seeded random puzzle from today's date. Everyone still gets the same one, so the game never breaks.

**How many puzzles are there?** With 150 entities there are ~22,000 ordered pairs. Even if only 10% fall in a good difficulty band, that's ~2,000 puzzles, more than 5 years of dailies. Adding entities grows this quickly.

**Each entry** stores `date`, `startId`, `endId`, `par`, `difficulty` and `dataVersion`. The build warns if a data change would alter the par of a puzzle that is already scheduled.

### 5.1 What players can see

The repo being public doesn't change much. Anything the browser uses has to be downloaded, so it can be read in the browser's developer tools even from a private repo.

| Data | Visible? | Does it matter? |
|---|---|---|
| `graph.json` (curated links) | Yes | No. It's public Wikidata facts, and with live checking it's not even the full answer key. |
| `puzzles.json` (future dailies) | Yes | Slightly: someone could peek at tomorrow's puzzle. **Fix if needed (Phase 4):** keep the schedule in Supabase and serve only today's entry. |
| Solvers / bots | Can't be prevented | Anyone could script Wikidata. This is accepted for a casual game. The server checks every leaderboard path is valid (§6), but it can't prove a human found it. |

## 6. Anti-cheat (Phase 4 only)

Leaderboard results are **re-validated on the server**. The client sends its path, not a score:

```
submit_result(puzzle_date, path: text[], time_ms, hints_used, strikes)
```

A **Supabase Edge Function** (free tier: 500k calls/month) re-checks every step of the path:
- If a link is in the curated `edges` table or the `verified_links` cache, it's accepted instantly.
- Otherwise the client sent the Wikidata property it claims proves the link (e.g. `P54`). The function makes **one targeted Wikidata lookup** to confirm it, then caches it in `verified_links`.
- It also checks that the path starts and ends correctly and that `time_ms` is plausible (for example, ≥ 3 s).
- It then **computes the score itself**, using the same formula as the client.

A tampered client can't post an impossible path. It can still fake its time, which is acceptable for a casual game.

**Bonus:** `verified_links` becomes a growing list of real links that players discovered. We can review it now and then and promote the good ones into the curated graph, which improves par values and hints over time.

---

# Part 2: Low-Level Design (LLD)

## 7. Project structure

```
six-degrees/
├── data/
│   ├── seeds.json                # list of entities we want (name, Wikidata ID, category)
│   ├── imported/                 # GENERATED by import-wikidata.ts, never hand-edited
│   │   ├── entities.json
│   │   └── relationships.json
│   ├── manual.json               # optional hand-written links Wikidata lacks
│   ├── blocked.json              # ultra-generic Wikidata items that can't be used ("human", "Earth")
│   └── rejected.json             # imported links we've decided to drop
├── scripts/
│   ├── import-wikidata.ts        # seeds → facts from Wikidata → data/imported/
│   ├── build-graph.ts            # validates data → public/graph.json
│   ├── generate-puzzles.ts       # picks daily puzzles → public/puzzles.json
│   └── graph-report.ts           # degree stats, disconnected nodes, hubs
├── public/
│   ├── graph.json                # generated, compact
│   └── puzzles.json              # generated daily schedule
├── src/
│   ├── core/                     # PURE TypeScript: no React, no DOM, no fetch
│   │   ├── types.ts
│   │   ├── graph.ts              # Graph class: adjacency, lookup
│   │   ├── bfs.ts                # shortestPath, distance, allShortestPaths
│   │   ├── validation.ts         # validateStep, validatePath, LinkChecker interface
│   │   ├── wikidataRules.ts      # allowed properties + sentence templates (shared with import script)
│   │   ├── scoring.ts            # computeScore
│   │   ├── game.ts               # game state reducer (state machine)
│   │   ├── hints.ts              # nextHint
│   │   ├── puzzles.ts            # daily(date), random(seed, difficulty)
│   │   ├── random.ts             # seeded PRNG (mulberry32), hashString
│   │   └── share.ts              # share text + challenge URL encode/decode
│   ├── services/                 # side effects: the ONLY place that does I/O
│   │   ├── dataLoader.ts         # fetch graph.json / puzzles.json
│   │   ├── wikidataClient.ts     # fetch entity facts + search, with in-memory cache
│   │   ├── linkCheckers.ts       # CuratedChecker, WikidataChecker, ChainedChecker
│   │   ├── storage.ts            # localStorage wrapper (versioned)
│   │   └── api.ts                # Supabase client (Phase 4)
│   ├── ui/
│   │   ├── hooks/                # useGame, useTimer, useEntitySearch
│   │   ├── components/           # EntityCard, PathGraph, SearchBox, ...
│   │   ├── screens/              # Home, Game, Completion, Leaderboard
│   │   └── theme/                # Tailwind config tokens, motion presets
│   ├── App.tsx
│   └── main.tsx
├── tests/                        # Vitest: mirrors src/core
└── supabase/migrations/          # Phase 4 SQL
```

**Rule:** files in `src/core` may import only from `src/core`. This is enforced with an ESLint `no-restricted-imports` rule. Because of this, all game logic is unit-testable without a browser.

## 8. Data model

### 8.1 Where the connection data comes from

**How the engine decides a connection is valid:** only **direct neighbours** count. When the player is on Ronaldo and types "Portugal", the engine asks two questions in order:

1. **Is there an edge Ronaldo → Portugal in our curated `graph.json`?** This is instant and works offline.
2. **If not (Phase 2+): does Wikidata have a fact linking them,** of an approved type, in either direction? This is a live lookup of about 0.3 s (§9.2).

If either answer is yes, the step is accepted and its explanation is shown. If both are no, it's a strike.

**What the curated graph is for:** picking good puzzle start/end pairs, computing par, and giving hints. It no longer has to contain every possible link, so a missing fact never makes the game unfair.

**Where the edges come from: Wikidata, not Wikipedia scraping.**

| Option | Verdict |
|---|---|
| Scrape Wikipedia articles | ❌ Article links aren't relationships. "Ronaldo" links to "Nike", "Madeira", "Ballon d'Or", and the type of link isn't stated. Parsing is fragile, and the text is CC BY-SA (attribution and share-alike). |
| **Wikidata** (Wikipedia's structured database) | ✅ Every fact is already typed: *Ronaldo → country of citizenship → Portugal*. It's **CC0 (public domain)**, free, and has a free query API. |
| Ask an AI to generate links | ❌ Can make facts up. The brief rules this out for the MVP. |
| Type everything by hand | ⚠️ Fine for the first 40 entities in Phase 1, but too slow beyond that. |

**The import pipeline (runs on demand, not daily):**

```mermaid
flowchart LR
    SEEDS["data/seeds.json<br/>entities we want"] --> IMP["import-wikidata.ts<br/>fetch chosen facts"]
    IMP --> IMPD["data/imported/*.json"]
    MAN["data/manual.json<br/>extra hand-written links"] --> BUILD
    REJ["data/rejected.json<br/>links to drop"] --> BUILD
    IMPD --> BUILD["build-graph.ts<br/>merge + validate"]
    BUILD --> OUT["public/graph.json"]
```

1. **You list entities** in `seeds.json` by name: `{ "name": "Thor", "category": "mythology", "hint": "Norse god" }`. The script finds the Wikidata ID (using `hint` to pick between same-name items), writes it back into `seeds.json`, and lists doubtful matches for review.
2. **The import script** asks Wikidata, in a few SPARQL queries, for every approved fact between any two known entities (table below). It **keeps only facts where both ends are in our seed list.** Ronaldo has hundreds of facts on Wikidata, but we keep "→ Portugal" only because Portugal is also a seed. This "closed world" is what keeps the graph small and recognisable.
3. **Explanations are generated from templates**, e.g. `citizen_of` → "Cristiano Ronaldo is a citizen of Portugal." The `reference` is the Wikidata item link.
4. **You review the diff** in the pull request. Anything wrong or boring goes into `rejected.json`, and it stays rejected on every future import.
5. **Fun links Wikidata doesn't have** (e.g. *ESA → The Moon*: "ESA's SMART-1 probe orbited the Moon") go in `manual.json`. They're written once and kept forever.

**Wikidata properties we import (MVP):**

| Wikidata property | Our type | Example |
|---|---|---|
| P27 country of citizenship | `citizen_of` | Ronaldo → Portugal |
| P54 member of sports team | `played_for` | Ronaldo → Real Madrid |
| P161 cast member | `features_actor` (reverse: `acted_in`) | Titanic → Leonardo DiCaprio |
| P57 director | `directed_by` | Inception → Christopher Nolan |
| P463 member of | `member_of` | Portugal → ESA |
| P17 country | `located_in` | Eiffel Tower → France |
| P131 located in admin. area | `located_in` | Hollywood → Los Angeles |
| P159 headquarters location | `headquartered_in` | Google → Mountain View |
| P112 founded by | `founded_by` | Tesla → Elon Musk |
| P26 spouse | `married_to` | (bidirectional) |
| P1344 participant in | `participated_in` | Usain Bolt → 2008 Olympics |
| P397 parent astronomical body | `orbits` | Moon → Earth |
| P138 named after | `named_after` | Jupiter (planet) → Jupiter (god) *(a great Space ↔ Mythology bridge)* |
| P22 / P25 father / mother | `child_of` | Hercules → Zeus |
| P1441 present in work | `appears_in` | Thor → Thor (film) |
| P144 based on | `based_on` | Troy (film) → Iliad |
| P50 author | `written_by` | The Hobbit → J. R. R. Tolkien |
| P175 performer | `performed_by` | Thriller (album) → Michael Jackson |
| P170 creator | `created_by` | Mona Lisa → Leonardo da Vinci |
| P19 place of birth | `born_in` | Ronaldo → Funchal |
| P69 educated at | `studied_at` | Barack Obama → Harvard University |
| P108 employer | `worked_for` | |
| P166 award received | `won` | Leonardo DiCaprio → Academy Award for Best Actor |

The **same list** decides which facts the import script keeps and which facts the live check accepts. It lives in `core/wikidataRules.ts`, along with a sentence template per property. Facts like "instance of", "sex or gender", "occupation" and "language spoken" are **not** on the list, because they would connect almost everything.

**How often does this run?** Only when you want to grow the game, e.g. "add 30 music entities" = add 30 lines to `seeds.json`, then run the **Import from Wikidata** workflow from GitHub's Actions tab (or `npm run import` locally), and skim the diff. There's nothing to do day to day.

*Note: the import runs in GitHub Actions or on your machine, never in the player's browser. Wikidata asks automated clients to identify themselves: the User-Agent is a generic project name, plus contact details only if you set `WIKIDATA_CONTACT`.*

### 8.2 File formats

Hand-written `manual.json` entries use the same shape as the generated files:

```ts
// one entity (same shape in data/imported/dataset.json and data/manual.json)
{
  "id": "Q11571",                   // the Wikidata ID: same ID space for curated and live entities
  "name": "Cristiano Ronaldo",
  "aliases": ["CR7", "Ronaldo"],    // used by search
  "category": "person",             // see Category enum
  "description": "Portuguese footballer",
  "image": "optional-url-or-path",
  "hub": false                      // true = never used as puzzle endpoint
}

// one relationship
{
  "id": "rel-0001",
  "source": "Q11571",                // Cristiano Ronaldo
  "target": "Q45",                   // Portugal
  "type": "citizen_of",
  "explanation": "Ronaldo was born in Funchal, Portugal and captains the national team.",
  "reference": "https://www.wikidata.org/wiki/Q11571",
  "bidirectional": true,
  "reverseType": "home_country_of",            // required if bidirectional
  "reverseExplanation": "Portugal is Cristiano Ronaldo's home country." // optional, defaults to explanation
}
```

**Entity IDs are Wikidata IDs** (`Q11571` = Cristiano Ronaldo, `Q45` = Portugal). Curated and live entities then share one ID space, so a path can mix them freely.

**Categories (9):** `person`, `place` (country/city/landmark), `screen` (film/TV), `organization` (companies, agencies, bands), `sports_team`, `event`, `concept` (science/space/inventions), `mythology` (deities, heroes, creatures), `creative_work` (books, paintings, albums, songs). Live entities that don't fit get `other`.

**Relationship types** are a fixed list in `core/types.ts` (e.g. `citizen_of`, `member_of`, `acted_in`, `located_in`, `founded`, `played_for`, `participated_in`, `discovered`, `orbits`, …). Each type has a human label template, e.g. `acted_in` → "{source} acted in {target}".

### 8.3 TypeScript types (`core/types.ts`)

```ts
export type EntityId = string;

export interface Entity {
  id: EntityId;
  name: string;
  aliases: string[];
  category: Category;
  description: string;
  image?: string;
  hub: boolean;
}

export interface Edge {               // one DIRECTED edge, after expansion
  id: string;                         // "rel-0001", "rel-0001~r" for reverse, "wd:Q11571:P54:Q8682" for live
  from: EntityId;
  to: EntityId;
  type: RelationshipType;
  explanation: string;
  reference?: string;
  source: 'curated' | 'wikidata';     // how this link was proven
  wikidataProperty?: string;          // e.g. "P54": evidence the server re-checks (§6)
}

export interface Puzzle {
  id: string;                         // "daily-2027-01-15" | "endless-<seed>"
  startId: EntityId;
  endId: EntityId;
  par: number;                        // curated-graph BFS distance, fixed when the puzzle is made
  difficulty: 'easy' | 'medium' | 'hard';
  dataVersion: string;
}
```

### 8.4 Build-time validation (`scripts/build-graph.ts`)

The build **fails** if any of these is true:
- Duplicate entity IDs or relationship IDs.
- A relationship points to an entity ID that doesn't exist.
- `explanation` is empty or longer than 200 characters.
- `bidirectional: true` without a `reverseType`.
- A self-loop (`source === target`).
- The same directed pair is defined twice.

It **warns** (report only) when:
- An entity has fewer than 2 connections (it would be hard to reach).
- An entity is not in the largest connected component.
- An edge used by a scheduled puzzle's par path was changed.

Output: `public/graph.json` (compact entities and expanded directed edges) with `dataVersion = sha256(contents).slice(0,8)`.

### 8.5 In-memory graph (`core/graph.ts`)

```ts
class Graph {
  private entities: Map<EntityId, Entity>;
  private out: Map<EntityId, Map<EntityId, Edge>>;  // from → (to → edge)

  getEntity(id): Entity | undefined
  getEdge(from, to): Edge | undefined         // O(1): this IS the validity check
  neighbours(id): EntityId[]
  allEntities(): Entity[]
}
```

Lookups take O(1). Memory for 200 nodes and 1,000 directed edges is negligible.

## 9. Core algorithms

### 9.1 BFS (`core/bfs.ts`)

```ts
shortestPath(g, start, end): EntityId[] | null   // null = disconnected
distance(g, start, end): number | null
distancesFrom(g, start): Map<EntityId, number>   // one BFS, used for hints
```

- This is standard BFS with a `parent` map, and the path is rebuilt backwards from `end`.
- Neighbours are visited in **sorted ID order**. That way, ties between equal-length paths always resolve the same way, so the par path shown on the completion screen is the same for everyone.
- Cost is O(V + E). For 200 nodes it runs in well under 1 ms, so we can run it at any time.

### 9.2 Step & path validation (`core/validation.ts`, `services/linkCheckers.ts`)

Checking a link is behind one small interface, so curated-only (Phase 1) and curated + live (Phase 2) use the same game code:

```ts
// core/validation.ts — pure, no I/O
interface LinkChecker {
  check(from: EntityId, to: EntityId): Promise<LinkResult>;
}
type LinkResult =
  | { ok: true;  edge: Edge }
  | { ok: false; reason: 'NO_RELATIONSHIP' | 'TOO_BROAD' | 'UNAVAILABLE' };

type StepResult =
  | LinkResult
  | { ok: false; reason: 'ALREADY_IN_PATH' };

preCheck(path, candidate): StepResult | null    // sync rules: repeats, etc.
validatePath(checker, puzzle, path): Promise<{ valid: boolean; edges: Edge[]; error?: string }>
```

```ts
// services/linkCheckers.ts
CuratedChecker(graph)                // graph.getEdge(from, to): instant
WikidataChecker(client, rules)       // live, explained below
ChainedChecker([curated, wikidata])  // first "ok" wins
```

**How `WikidataChecker.check(from, to)` works:**

```mermaid
flowchart TD
    A["Player guesses X while on Y"] --> B{"X on blocklist?"}
    B -- yes --> TB["'Too broad': no strike"]
    B -- no --> C["One SPARQL query (cached):<br/>approved facts Y→X or X→Y?"]
    C -- "Y → X" --> OK["✅ Accept<br/>forward template"]
    C -- "X → Y" --> OK2["✅ Accept<br/>reverse-direction template"]
    C -- none --> NO["❌ Strike"]
    C -- "error / > 4 s" --> UN["'Couldn't check': no strike"]
```

- **API:** one query to the Wikidata Query Service (`query.wikidata.org/sparql`) asks for approved facts between the two items in both directions, and returns only the matching property IDs (a few hundred bytes). It's called straight from the browser, so no server is involved, and results are cached for the session. *(Implementation note: we first planned to load each item's full fact list with `wbgetentities`, but for big items like "United States" that's megabytes per guess.)*
- **Explanation:** generated from the property's template, e.g. P54 → "Cristiano Ronaldo played for Real Madrid." It links to the Wikidata page as the reference. The UI marks it with a small "via Wikidata" tag.
- **Wikidata unreachable or slow (> 4 s):** the result is `UNAVAILABLE`. The player sees "Couldn't check that link, try again", and it's **not** a strike. Curated links still work.
- **Order of `check` rules:** first the sync `preCheck` (no repeats), then curated, then live.

**Search box (Phase 2+):** results from the curated graph show first and instantly. Below them, Wikidata's `wbsearchentities` results appear after a 250 ms typing pause, each with its short description so players can pick the right one ("Mercury, planet" vs "Mercury, Roman god").

**Hints with live nodes:** hints come from the curated graph. If the player is on a node that isn't in it, the hint is based on the **last curated node in their path**, e.g. "From Portugal, try an organization…".

### 9.3 Scoring (`core/scoring.ts`)

The formula is kept simple and readable on purpose:

```
extraSteps = stepsUsed − par                      (≥ 0)
longSteps  = stepsUsed − 6                         (≥ 0)   // "six degrees" threshold

base          = 1000
stepPenalty   = 150 × extraSteps
lengthPenalty = 100 × longSteps                   // extra cost for very long paths
hintPenalty   = 100 × hintsUsed
strikePenalty =  50 × strikes
timeBonus     = round(200 × max(0, 1 − seconds / 300))   // 0 after 5 min
shortcutBonus = stepsUsed < par ? 100 × (par − stepsUsed) : 0   // beat our curated best

score   = max(100, base − stepPenalty − lengthPenalty − hintPenalty − strikePenalty) + timeBonus + shortcutBonus
perfect = (stepsUsed <= par)   → "Par!" badge, or "Shortcut found!" if below par
```

There's **no maximum path length**. Finishing always earns at least 100 points, so completing a long path still beats giving up (which scores 0).

How path length affects the score for a puzzle whose par is 3 (no hints or strikes, before the time bonus):

| Connections used | Step penalty | Length penalty | Score |
|---|---|---|---|
| 2 (shortcut!) | 0 | 0 | **1100** 🚀 |
| 3 (par) | 0 | 0 | **1000** ⭐ |
| 4 | 150 | 0 | **850** |
| 5 | 300 | 0 | **700** |
| 6 | 450 | 0 | **550** |
| 7 | 600 | 100 | **300** |
| 8 | 750 | 200 | **100** (floor) |
| 12 | … | … | **100** (floor) |

Examples with time: a par path in 60 s with no hints → **1160**. One extra step, one strike, 2 minutes → **920**.
All constants sit in one `SCORING` object, so tuning them is a one-line change.

### 9.4 Puzzle selection (`core/puzzles.ts`)

```ts
dailyPuzzle(schedule, dateUTC): Puzzle
randomPuzzle(g, seed, difficulty): Puzzle
```

**Difficulty = curated BFS distance (par):** easy = 3, medium = 4, hard = 5–7. Par 2 is never used: with hubs like the UK almost any pair is "X → country → Y", which is too easy. Place links also count through chains of "located in" (P131), both in the live check and in the import, so a city counts as in its region and country.

`randomPuzzle` loop: seeded PRNG → pick a non-hub start → run `distancesFrom(start)` once → collect non-hub nodes whose distance falls in the difficulty band → pick one with the PRNG. If none qualify, try the next start. This always terminates, because the build guarantees a large connected component.

**Endless mode** uses seed = `Date.now()` and stores the seed so a round can be shared or replayed.
**Speedrun** = a sequence of `randomPuzzle(g, baseSeed + i, ...)` with difficulty ramping up.

### 9.5 Sharing & challenge links (`core/share.ts`)

**Share text** (copied to the clipboard, or sent with the Web Share API on mobile):

```
Six Degrees #142 🔗
Ronaldo → … → The Moon
🟢🟢🟢  3 links (par 3) ⭐
⏱ 0:48   🏆 1168
sixdegrees.game/d/142
```

**Challenge link (no backend):**
`/c/<base64url({ s: startId, e: endId, by: "Sam", st: 4, t: 63, sc: 980 })>`
The friend plays the same pair, and the completion screen shows "You vs Sam". The data is unsigned, so this is for fun and not for ranked play. Phase 4 adds a `challenges` table for persistent, verified history.

## 10. Game state machine (`core/game.ts`)

```mermaid
stateDiagram-v2
    [*] --> ready
    ready --> playing: START
    playing --> checking: GUESS
    checking --> playing: GUESS_RESULT (ok / strike / too broad / unavailable)
    checking --> completed: GUESS_RESULT ok and X is the destination
    playing --> playing: UNDO / HINT
    playing --> failed: 5th strike (daily) / GIVE_UP
    completed --> [*]
    failed --> [*]
```

```ts
interface GameState {
  status: 'ready' | 'playing' | 'checking' | 'completed' | 'failed';
  pendingGuess: EntityId | null;     // set while a live check is in flight
  puzzle: Puzzle;
  path: EntityId[];          // starts as [puzzle.startId]
  edges: Edge[];             // edges.length === path.length - 1
  strikes: number;
  hintsUsed: number;
  startedAt: number | null;  // epoch ms
  finishedAt: number | null;
  lastFeedback: StepResult | null;   // drives UI shake / explanation popover
}

type Action =
  | { type: 'START'; now: number }
  | { type: 'GUESS'; id: EntityId }
  | { type: 'GUESS_RESULT'; id: EntityId; result: StepResult; now: number }
  | { type: 'UNDO' }
  | { type: 'HINT' }
  | { type: 'GIVE_UP'; now: number };

function gameReducer(g: Graph, state: GameState, action: Action): GameState
```

- This is a **pure function**: time is passed in as `now` and never read inside, so it is fully deterministic and easy to test.
- React uses it through `useReducer` inside `useGame()`. The UI only dispatches actions and renders state.
- The reducer never waits on the network. `useGame` dispatches `GUESS`, calls `checker.check()`, then dispatches `GUESS_RESULT`. A result whose `id` no longer matches `pendingGuess` (e.g. the player pressed Undo meanwhile) is ignored.
- On `completed` or `failed`, `useGame` calls `storage.saveResult()` (and `api.submitResult()` in Phase 4).

## 11. UI design

### 11.1 Screens

| Screen | Contents |
|---|---|
| **Home** | Logo, "Today's puzzle #N" CTA, mode buttons (Daily / Endless / Speedrun), streak counter |
| **Game** | Top bar (title, timer, connection count, strikes ●●●○○) · Start card (left/top) · Destination card (right/bottom) · **PathGraph** in the centre · SearchBox · Hint button · Undo · Give up |
| **Completion** | Success animation · full chain with each edge's explanation (and a "via Wikidata" tag on live links) · your steps vs par (par path drawn as a second ghost line) · Phase 4: best path anyone found today · time · score breakdown · Share / Challenge a friend buttons |
| **Leaderboard** (P4) | Today's top 100 · your rank · friends filter |

### 11.2 Component tree

```
App
└── Router (Home | Game | Completion | Leaderboard)
    └── GameScreen
        ├── TopBar            (Timer, StepCounter, StrikeMeter)
        ├── EntityCard ×2     (start, destination)
        ├── PathGraph         (SVG nodes + glowing animated edges, Framer Motion)
        │   └── EdgeTooltip   (explanation shown on each new link)
        ├── SearchBox         (curated matches instantly, then Wikidata results; keyboard-first)
        └── ActionBar         (Hint, Undo, Give up)
```

### 11.3 Key interaction details
- **Search:** in-memory fuzzy match over curated names and aliases first. A tiny hand-written scorer (prefix > word-start > substring) is enough, so no library is needed. Wikidata results follow (§9.2). Arrow keys plus Enter work, and the box is autofocused.
- **Checking a live link:** the candidate node appears faded with a pulsing line while the check runs (about 0.3 s). It then either locks in with a glow or shakes away.
- **Valid step:** the new node animates in, the edge "draws" with a glow, and the explanation toast appears for about 2.5 s.
- **Invalid step:** the input shakes and shows a red message: "No known link between Portugal and NASA". The strike meter ticks up.
- **PathGraph layout:** for ≤ 9 nodes, a simple horizontal chain on desktop and a vertical one on mobile is clearer than force-directed layouts. The positions are computed directly, so there's no graph-layout library.
- **Theme:** near-black background (`#0B0D12`) with a subtle radial gradient, one accent glow colour per category, an Inter or Geist font, and `prefers-reduced-motion` respected.

## 12. Persistence

### 12.1 localStorage (Phases 1–3)

```ts
key: "sixdeg:v1"
{
  dailyResults: { [date: string]: { path, steps, timeMs, score, status } },
  stats: { played, wins, currentStreak, maxStreak, perfectCount },
  endless: { best: number, played: number },
  speedrun: { bestCount: number },
  settings: { reducedMotion?: boolean }
}
```

The `v1` key is versioned, and `storage.ts` migrates old shapes. If localStorage is unavailable (private mode), the game falls back to in-memory storage.

### 12.2 Supabase schema (Phase 4)

```sql
-- Mirror of the graph, needed for server-side validation
create table entities (id text primary key, name text not null, category text not null);
create table edges (
  from_id text references entities(id),
  to_id   text references entities(id),
  type    text not null,
  primary key (from_id, to_id)
);

create table daily_puzzles (
  puzzle_date date primary key,
  start_id text not null, end_id text not null,
  par int not null
);

-- Links players proved live via Wikidata; reused by the server and reviewed for promotion
create table verified_links (
  from_id text not null,
  to_id   text not null,
  wikidata_property text not null,          -- e.g. 'P54'
  first_seen timestamptz default now(),
  times_used int default 1,
  primary key (from_id, to_id)
);

create table profiles (
  id uuid primary key references auth.users(id),   -- anonymous auth user
  display_name text check (char_length(display_name) between 2 and 20),
  created_at timestamptz default now()
);

create table daily_results (
  user_id uuid references profiles(id),
  puzzle_date date references daily_puzzles(puzzle_date),
  path text[] not null,
  evidence text[] not null,          -- per step: 'curated' or a Wikidata property like 'P54'
  steps int not null,
  time_ms int not null,
  hints int not null,
  strikes int not null,
  score int not null,               -- computed by the server, never trusted from the client
  created_at timestamptz default now(),
  primary key (user_id, puzzle_date) -- one ranked attempt per day
);
create index on daily_results (puzzle_date, score desc, time_ms asc);
```

- **Row Level Security:** `daily_results` can be read by anyone and has **no direct insert**. Inserts happen only through the `submit_result` Edge Function, which validates the path and computes the score (§6).
- **Best path today** = `select min(steps) from daily_results where puzzle_date = today`. This is a cheap indexed query.
- **Auth:** Supabase **anonymous sign-in**, so the player gets a user ID with no email. Later they can "upgrade" to an email or OAuth account and keep their history.
- The graph tables are filled by a script from the same `graph.json` used at build time.

## 13. Testing strategy

**Unit tests (Vitest, `tests/core/*`), all on a tiny hand-made fixture graph:**

| Area | Cases |
|---|---|
| BFS | direct neighbour (1); multi-hop; start = end (0); **disconnected → null**; respects edge direction; deterministic tie-break |
| Relationship check | existing edge ok; reverse of a one-way edge rejected; reverse of a bidirectional edge ok with reverse wording |
| Path validation | valid path; wrong start/end; broken link mid-path; repeated node; long paths still valid |
| Live checker (mocked `fetch` with recorded Wikidata responses) | forward fact accepted; reverse fact accepted with reverse wording; non-approved property rejected; blocklisted item → TOO_BROAD; timeout → UNAVAILABLE (no strike); cache prevents a second fetch |
| Chained checker | curated hit skips the network; curated miss falls through to live |
| Game reducer | guess → checking → result; stale result after Undo ignored; TOO_BROAD/UNAVAILABLE aren't strikes; add valid/invalid node; strike counting; 5th strike → failed; undo; reaching destination → completed; actions ignored after completion |
| Scoring | par; below-par shortcut bonus; extra steps; >6-step length penalty; 100-point floor; hints; time bonus edges (0 s, 300 s, >300 s); never negative |
| Puzzles | same date → same puzzle; schedule is append-only; no pair repeats in 365 days; different seeds → different pairs; difficulty bands respected; hub nodes never chosen |
| Data | build script rejects dangling refs, duplicates, missing explanations |

**CI (GitHub Actions, free):** on every push, run `typecheck → lint → test → build-graph`. A broken dataset can't be deployed.
**Later:** one Playwright smoke test that plays a full puzzle end-to-end.

## 14. Dataset plan

Because live checking accepts any approved Wikidata fact, the curated graph doesn't need to cover everything. It needs **recognisable start/end points** and **enough links to compute a sensible par**. Breadth matters more than depth.

- **Target:** ~300 entities and ~800 relationships, imported from Wikidata.
- **12 theme clusters**, each densely linked inside and bridged to the others:

| Cluster | Example entities | Example bridges to other clusters |
|---|---|---|
| Football & sport | Ronaldo, Messi, Real Madrid, Olympics, Usain Bolt | countries, cities, awards |
| Film & TV | Titanic, Inception, Game of Thrones, DiCaprio | books (based on), myths, awards |
| Music | Michael Jackson, The Beatles, Thriller | cities, films (soundtracks), awards |
| Space | Moon, Mars, NASA, ESA, Neil Armstrong | **mythology (planet names)**, countries |
| Mythology | Zeus, Thor, Hercules, Medusa, Odin | planets, films, books, constellations |
| Literature | Shakespeare, Tolkien, Harry Potter, The Iliad | films, myths, universities |
| Art | Mona Lisa, Leonardo da Vinci, Van Gogh, Louvre | cities, museums, history |
| Tech & companies | Apple, Google, Tesla, Elon Musk | founders, cities, space |
| Science & inventions | Einstein, Marie Curie, telephone, Nobel Prize | universities, countries |
| Geography & landmarks | Portugal, Paris, Eiffel Tower, Mount Everest | everything |
| History | Napoleon, Cleopatra, World War II, Roman Empire | myths, places, films |
| Food & animals | Pizza, Sushi, Lion, Panda | countries (origin), mascots, films |

- Every entity has **≥ 3 curated connections**, and at least 50 "bridge" entities connect two or more clusters.
- Facts come from **Wikidata** (§8.1) plus a small `manual.json` for fun links. Every curated link is reviewed in a pull request once, when it's first imported. No AI-generated edges.
- `graph-report.ts` prints degree distribution and cluster bridges, so gaps are easy to spot.

## 15. Build order (Phase 1 checklist)

1. Scaffold Vite + React + TS + Tailwind + Vitest + ESLint.
2. `core/types.ts`, `graph.ts`, `bfs.ts`, `validation.ts` with tests.
3. A small seed dataset (~40 entities, typed by hand in `manual.json`) and `build-graph.ts`.
4. `import-wikidata.ts` to grow to ~300 entities.
5. `game.ts` reducer with tests.
6. Game screen: cards, search box, simple path list, completion screen.
7. **Playtest:** is it fun? Tune the dataset before adding polish.

**Phase 2 adds the live check:** `wikidataClient.ts` → `WikidataChecker` (tested against recorded responses) → `ChainedChecker` → Wikidata results in the search box → "checking" animation. Then tune the blocklist by playtesting.

Phases 2–5 follow the brief. Each phase ends with a deploy and a playtest.

---

## 16. Decisions

**Confirmed in review:**
- Search shows all entities, and a wrong guess costs a strike (G2/G3).
- The daily puzzle ends after 5 strikes. Endless mode has no fail state (G4).
- Hosting on Cloudflare Pages.
- The scoring constants in §9.3 are the starting point.
- No step limit: longer paths lose more points, with extra cost after 6 connections (G12).
- Any real link counts: curated graph first, live Wikidata check as a fallback (G13).
- Par plus "Shortcut found!" instead of a guaranteed optimal (G14).
- Wikidata is the data source. Twelve theme clusters, including Mythology (§14).
- A public repo and data are acceptable (§5.1).

**Still open (can be decided during playtesting):**
1. The exact blocklist of "too broad" items, and whether any allowed property turns out too generous.
2. The shortcut bonus size (currently +100 per step under par).
