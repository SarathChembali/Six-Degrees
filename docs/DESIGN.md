# Six Degrees: Design Document (HLD + LLD)

> **Status:** Draft for review
> **Scope:** Phases 1–5 from the project brief. Build order: Phase 1 first.
> **Cost target:** $0/month until usage forces an upgrade (see §3).

---

## 0. TL;DR

- **The game is a static website.** The graph data (~200 entities, ~500 edges) ships to the browser as one small JSON file. All gameplay logic (validation, BFS, scoring, daily puzzle selection) runs in the browser. The game needs no server to work.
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

    subgraph SB["Supabase (free) · Phase 4+"]
        AUTH["Anonymous auth"]
        DB[("Postgres<br/>results, profiles")]
        RPC["submit_result()<br/>server-side path check"]
    end

    Browser -- "load once (CDN cached)" --> STATIC
    UI -. "Phase 4: submit / read leaderboard" .-> RPC
    RPC --> DB
    UI -.-> AUTH
```

**How it fits together:**

| Concern | Where it lives | Why |
|---|---|---|
| Graph data | Static JSON on the CDN | Small (well under 100 KB gzipped), changes rarely, costs nothing to serve |
| Gameplay rules | Browser (`core/`) | Instant feedback, works offline, $0 |
| Daily puzzle choice | `puzzles.json` + today's UTC date | Same for everyone, no server |
| Personal progress / streaks | `localStorage` | No accounts needed (Principle #2) |
| Leaderboards, friends, history | Supabase (Phase 4) | Only feature that needs shared state |

## 2. Phase-by-phase architecture

| Phase | What's added | Infra needed | Cost |
|---|---|---|---|
| 1. Prototype | Game screen, search, validation, BFS, completion screen | Local dev only (`vite dev`) | $0 |
| 2. Polish | Animations, graph view, timer, scoring, hints, difficulty | Cloudflare Pages deploy | $0 |
| 3. Daily | Daily schedule, persisted daily progress, share card | Same | $0 |
| 4. Backend | Leaderboards, profiles, challenge links, stats | + Supabase | $0 |
| 5. Expand | Endless, speedrun, bigger graph, user puzzles | Same (maybe lazy-loaded graph chunks) | $0 until thresholds in §3 |

> **Challenge a Friend works without a backend.** The puzzle and the challenger's result go into the URL (§9.4). Supabase only adds persistent history on top.

## 3. Free-tier plan and upgrade triggers

Limits as of writing. **Check the pricing pages before launch, because they change.**

| Service | Free tier gives us | What we use it for | Upgrade when… | Next tier |
|---|---|---|---|---|
| **Cloudflare Pages** | Unlimited static bandwidth & requests, 500 builds/month, commercial use allowed | Hosting the game | Builds > 500/mo (unlikely) or we need Pages Functions > 100k req/day | Workers Paid, ~$5/mo |
| **Supabase** | 500 MB Postgres, 50k monthly active users, 5 GB egress, 500k Edge Function calls. **Project pauses after 7 days of no activity.** | Leaderboards, anonymous profiles, stats | ~40k MAU, DB > 400 MB, egress near 5 GB, or the pausing becomes a problem | Pro, ~$25/mo |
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

The brief left these open. Below is the proposed answer for each. **Please confirm or change them.**

| # | Question | Proposed decision | Reasoning |
|---|---|---|---|
| G1 | What counts as a "connection"? | **One edge = one connection.** `Ronaldo → Portugal → ESA → Moon` = **3 connections**. | Unambiguous, and it matches BFS distance. |
| G2 | Does the search box show only valid neighbours? | **No. Search covers *all* entities.** The player has to *know* or *guess* the link. | If we listed only neighbours, the game would be just clicking around. |
| G3 | What happens on a wrong guess? | The node is rejected with a shake animation and counts as a **strike**. No progress is made. | Matches "invalid = no progress". Strikes cost points. |
| G4 | Is there a fail state? | **Daily:** 5 strikes = puzzle over (shows the optimal path). **Endless:** no fail, strikes only reduce score. | Gives the daily some tension without being harsh. |
| G5 | Can players undo? | **Yes**, they can remove the last node. Undo is free, but the timer keeps running. | Encourages exploring. |
| G6 | Can the path revisit a node? | **No.** Revisits are blocked as invalid, but they don't count as a strike. | A cycle is never a better path. |
| G7 | Which direction do edges go? | Edges are **directed** in data. A `bidirectional: true` flag auto-creates the reverse edge with its own wording (`acted_in` ↔ `features_actor`). | Satisfies "don't assume every relationship works both ways". |
| G8 | Can players build from both ends? | **MVP: start → destination only.** | Simpler UI and rules. Could be revisited later. |
| G9 | Hub entities (e.g. "United States", "Earth") make everything 2 hops | Curate them out of the MVP dataset, or tag them `hub: true` and exclude them from **puzzle endpoints**. | Keeps puzzles interesting. |
| G10 | When does the daily puzzle reset? | **00:00 UTC** for everyone. | Fair and deterministic, the same as Wordle-style games. |
| G11 | What do hints do? | Hint 1 shows the **category** of the next node on an optimal path. Hint 2 shows its **first letter**. Hint 3 shows the **name**. Each hint costs points. | Gradual help that keeps the player thinking. |
| G12 | Is there a step limit? | Max **8 connections** per attempt. | Stops endless wandering and fits the "six degrees" theme. |

## 5. Daily challenge fairness

- `puzzles.json` is generated **ahead of time** by a script and checked into git (for example, 365 days at a time).
- Each entry stores `date`, `startId`, `endId`, `optimalLength`, and **`dataVersion`**. If the graph changes later, an old puzzle can still be re-checked against the graph version it was made for. During Phases 1–3 we simply never edit edges that existing scheduled puzzles depend on (the build script warns about this).
- Today's puzzle = `puzzles.find(p => p.date === todayUTC())`. If there is no entry for today, fall back to a seeded random pick: `seed = hash("YYYY-MM-DD")`, using a deterministic PRNG (mulberry32).
- Pros: no server, identical for all players, and the schedule can be reviewed by hand. Con: future puzzles are visible in the bundle. That's acceptable for a casual game. If it matters later, move the schedule into Supabase and fetch only today's entry.

## 6. Anti-cheat (Phase 4 only)

Leaderboard results are **re-validated on the server**. The client sends its path, not a score:

```
submit_result(puzzle_date, path: text[], time_ms, hints_used, strikes)
```

A Postgres function (RPC) checks that each consecutive pair exists in the `edges` table, that the path starts and ends correctly, and that `time_ms` is plausible (for example, ≥ 3 s). It then **computes the score itself** using the same formula as the client. A tampered client can't post an impossible path. It can still fake a slow time as faster, which is acceptable for a casual game.

---

# Part 2: Low-Level Design (LLD)

## 7. Project structure

```
six-degrees/
├── data/                         # Source of truth: hand-curated, human-editable
│   ├── entities.json
│   └── relationships.json
├── scripts/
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
│   │   ├── validation.ts         # validateStep, validatePath
│   │   ├── scoring.ts            # computeScore
│   │   ├── game.ts               # game state reducer (state machine)
│   │   ├── hints.ts              # nextHint
│   │   ├── puzzles.ts            # daily(date), random(seed, difficulty)
│   │   ├── random.ts             # seeded PRNG (mulberry32), hashString
│   │   └── share.ts              # share text + challenge URL encode/decode
│   ├── services/                 # side effects: the ONLY place that does I/O
│   │   ├── dataLoader.ts         # fetch graph.json / puzzles.json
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

### 8.1 Source files (what we hand-edit)

```ts
// data/entities.json
{
  "id": "cristiano-ronaldo",        // kebab-case slug, stable forever
  "name": "Cristiano Ronaldo",
  "aliases": ["CR7", "Ronaldo"],    // used by search
  "category": "person",             // see Category enum
  "description": "Portuguese footballer",
  "image": "optional-url-or-path",
  "hub": false                      // true = never used as puzzle endpoint
}

// data/relationships.json
{
  "id": "rel-0001",
  "source": "cristiano-ronaldo",
  "target": "portugal",
  "type": "citizen_of",
  "explanation": "Ronaldo was born in Funchal, Portugal and captains the national team.",
  "reference": "https://en.wikipedia.org/wiki/Cristiano_Ronaldo",
  "bidirectional": true,
  "reverseType": "home_country_of",            // required if bidirectional
  "reverseExplanation": "Portugal is Cristiano Ronaldo's home country." // optional, defaults to explanation
}
```

**Categories (MVP, 7):** `person`, `place` (country/city/landmark), `film`, `organization` (incl. companies, agencies), `sports_team`, `event`, `concept` (science/space/etc.).

**Relationship types** are a fixed list in `core/types.ts` (e.g. `citizen_of`, `member_of`, `acted_in`, `located_in`, `founded`, `played_for`, `participated_in`, `discovered`, `orbits`, …). Each type has a human label template, e.g. `acted_in` → "{source} acted in {target}".

### 8.2 TypeScript types (`core/types.ts`)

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
  id: string;                         // "rel-0001" or "rel-0001~r" for reverse
  from: EntityId;
  to: EntityId;
  type: RelationshipType;
  explanation: string;
  reference?: string;
}

export interface Puzzle {
  id: string;                         // "daily-2027-01-15" | "endless-<seed>"
  startId: EntityId;
  endId: EntityId;
  optimalLength: number;              // BFS distance, precomputed
  difficulty: 'easy' | 'medium' | 'hard';
  dataVersion: string;
}
```

### 8.3 Build-time validation (`scripts/build-graph.ts`)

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
- An edge used by a scheduled puzzle's optimal path was changed.

Output: `public/graph.json` (compact entities and expanded directed edges) with `dataVersion = sha256(contents).slice(0,8)`.

### 8.4 In-memory graph (`core/graph.ts`)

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
- Neighbours are visited in **sorted ID order**. That way, ties between equal-length paths always resolve the same way, so the "optimal path" shown on the completion screen is the same for everyone.
- Cost is O(V + E). For 200 nodes it runs in well under 1 ms, so we can run it at any time.

### 9.2 Step & path validation (`core/validation.ts`)

```ts
type StepResult =
  | { ok: true;  edge: Edge }
  | { ok: false; reason: 'NO_RELATIONSHIP' | 'ALREADY_IN_PATH' | 'MAX_STEPS' | 'UNKNOWN_ENTITY' };

validateStep(g, path: EntityId[], candidate: EntityId): StepResult
validatePath(g, puzzle, path): { valid: boolean; edges: Edge[]; error?: string }
```

`validateStep` checks, in order: the entity exists → it isn't already in the path → the step limit isn't hit → `g.getEdge(last(path), candidate)` exists.
`validatePath` is the full re-check used on completion and (in SQL form) on the server.

### 9.3 Scoring (`core/scoring.ts`)

The formula is kept simple and readable on purpose:

```
extraSteps = stepsUsed − optimalLength            (≥ 0)

base       = 1000
stepPenalty  = 150 × extraSteps
hintPenalty  = 100 × hintsUsed
strikePenalty=  50 × strikes
timeBonus    = round(200 × max(0, 1 − seconds / 300))   // 0 after 5 min

score = max(0, base − stepPenalty − hintPenalty − strikePenalty) + timeBonus
perfect = (extraSteps === 0)   → "Optimal!" badge
```

Examples: an optimal path in 60 s with no hints → **1160**. One extra step, one strike, 2 minutes → **920**.
All constants sit in one `SCORING` object, so tuning them is a one-line change.

### 9.4 Puzzle selection (`core/puzzles.ts`)

```ts
dailyPuzzle(schedule, dateUTC): Puzzle
randomPuzzle(g, seed, difficulty): Puzzle
```

**Difficulty = BFS distance:** easy = 2, medium = 3–4, hard = 5–6.

`randomPuzzle` loop: seeded PRNG → pick a non-hub start → run `distancesFrom(start)` once → collect non-hub nodes whose distance falls in the difficulty band → pick one with the PRNG. If none qualify, try the next start. This always terminates, because the build guarantees a large connected component.

**Endless mode** uses seed = `Date.now()` and stores the seed so a round can be shared or replayed.
**Speedrun** = a sequence of `randomPuzzle(g, baseSeed + i, ...)` with difficulty ramping up.

### 9.5 Sharing & challenge links (`core/share.ts`)

**Share text** (copied to the clipboard, or sent with the Web Share API on mobile):

```
Six Degrees #142 🔗
Ronaldo → … → The Moon
🟢🟢🟢  3 links (optimal 3) ⭐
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
    playing --> playing: ADD_NODE (valid) / UNDO / HINT / STRIKE
    playing --> completed: ADD_NODE reaches destination
    playing --> failed: 5th strike (daily) / GIVE_UP
    completed --> [*]
    failed --> [*]
```

```ts
interface GameState {
  status: 'ready' | 'playing' | 'completed' | 'failed';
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
  | { type: 'ADD_NODE'; id: EntityId; now: number }
  | { type: 'UNDO' }
  | { type: 'HINT' }
  | { type: 'GIVE_UP'; now: number };

function gameReducer(g: Graph, state: GameState, action: Action): GameState
```

- This is a **pure function**: time is passed in as `now` and never read inside, so it is fully deterministic and easy to test.
- React uses it through `useReducer` inside `useGame()`. The UI only dispatches actions and renders state.
- On `completed` or `failed`, `useGame` calls `storage.saveResult()` (and `api.submitResult()` in Phase 4).

## 11. UI design

### 11.1 Screens

| Screen | Contents |
|---|---|
| **Home** | Logo, "Today's puzzle #N" CTA, mode buttons (Daily / Endless / Speedrun), streak counter |
| **Game** | Top bar (title, timer, connection count, strikes ●●●○○) · Start card (left/top) · Destination card (right/bottom) · **PathGraph** in the centre · SearchBox · Hint button · Undo · Give up |
| **Completion** | Success animation · full chain with each edge's explanation · your steps vs optimal (optimal path drawn as a second ghost line) · time · score breakdown · Share / Challenge a friend buttons |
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
        ├── SearchBox         (fuzzy search over name + aliases, keyboard-first)
        └── ActionBar         (Hint, Undo, Give up)
```

### 11.3 Key interaction details
- **Search:** in-memory fuzzy match over ~200 names and aliases. A tiny hand-written scorer (prefix > word-start > substring) is enough, so no library is needed. Arrow keys plus Enter work, and the box is autofocused.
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
  optimal_length int not null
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

- **Row Level Security:** `daily_results` can be read by anyone and has **no direct insert**. Inserts happen only through the `submit_result()` function (`security definer`), which validates the path and computes the score (§6).
- **Auth:** Supabase **anonymous sign-in**, so the player gets a user ID with no email. Later they can "upgrade" to an email or OAuth account and keep their history.
- The graph tables are filled by a script from the same `graph.json` used at build time.

## 13. Testing strategy

**Unit tests (Vitest, `tests/core/*`), all on a tiny hand-made fixture graph:**

| Area | Cases |
|---|---|
| BFS | direct neighbour (1); multi-hop; start = end (0); **disconnected → null**; respects edge direction; deterministic tie-break |
| Relationship check | existing edge ok; reverse of a one-way edge rejected; reverse of a bidirectional edge ok with reverse wording |
| Path validation | valid path; wrong start/end; broken link mid-path; repeated node; over max length |
| Game reducer | add valid/invalid node; strike counting; 5th strike → failed; undo; reaching destination → completed; actions ignored after completion |
| Scoring | optimal; extra steps; hints; time bonus edges (0 s, 300 s, >300 s); never negative |
| Puzzles | same date → same puzzle; different seeds → different pairs; difficulty bands respected; hub nodes never chosen |
| Data | build script rejects dangling refs, duplicates, missing explanations |

**CI (GitHub Actions, free):** on every push, run `typecheck → lint → test → build-graph`. A broken dataset can't be deployed.
**Later:** one Playwright smoke test that plays a full puzzle end-to-end.

## 14. Dataset plan (MVP)

- **Target:** ~150 entities, ~350 relationships, 7 categories.
- **Theme clusters** that are densely connected inside and bridged to each other: Football, Hollywood, Space, Music, Tech companies, World geography, History.
- Every entity has **≥ 3 connections**, and at least 30 "bridge" entities connect two or more clusters (e.g. Portugal, ESA, Elon Musk, Olympics).
- Facts are hand-curated, and each has a reference link. No AI-generated edges without human review.
- `graph-report.ts` prints degree distribution and cluster bridges, so gaps are easy to spot.

## 15. Build order (Phase 1 checklist)

1. Scaffold Vite + React + TS + Tailwind + Vitest + ESLint.
2. `core/types.ts`, `graph.ts`, `bfs.ts`, `validation.ts` with tests.
3. A small seed dataset (~40 entities) and `build-graph.ts`.
4. `game.ts` reducer with tests.
5. Game screen: cards, search box, simple path list, completion screen.
6. **Playtest:** is it fun? Tune the dataset before adding polish.

Phases 2–5 follow the brief. Each phase ends with a deploy and a playtest.

---

## 16. Decisions needed from you

1. **G2/G3**: Do you agree that search shows *all* entities and wrong guesses cost a strike? (This is the biggest decision for how the game feels.)
2. **G4**: Should the daily puzzle end after 5 strikes, or have no fail state?
3. **Hosting:** Is Cloudflare Pages OK (recommended), or would you prefer Vercel?
4. **Scoring constants** in §9.3: are they fine as a starting point?
5. **Dataset themes** in §14: any clusters you want to add or drop?
