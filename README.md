# Six Degrees

Connect two seemingly unrelated things through a chain of real, explainable links, using as few links as you can.

> Cristiano Ronaldo → Portugal → European Space Agency → Moon

The design (HLD + LLD) is in [`docs/DESIGN.md`](docs/DESIGN.md).

## Status: Phase 2

- Daily puzzle (same for everyone per UTC date, 5 strikes) and Endless mode (easy / medium / hard)
- **Any real connection counts:** links in our curated data are instant; anything else is checked live against [Wikidata](https://www.wikidata.org). The search box also suggests Wikidata items.
- Every valid link shows why it's valid; wrong links cost a strike ("too broad" items and network hiccups don't)
- Hints (category → first letter → name), par from the curated graph (BFS), timer, score, animated chain and completion screen
- Curated dataset: hand-written links (`data/manual.json`) plus links imported from Wikidata (`data/seeds.json` → `data/imported/`)

Next (Phase 3): saved progress and streaks, a fixed daily schedule, share cards.

## Install and play locally

**You need:** [Node.js](https://nodejs.org) 22 or newer (`node -v` to check; npm comes with it) and Git.

```bash
# 1. Get the code
git clone https://github.com/SarathChembali/Six-Degrees.git
cd Six-Degrees

# 2. Install dependencies (first time only, about a minute)
npm install

# 3. Start the game
npm run dev
```

Then open **http://localhost:5173** in your browser. Stop the server with `Ctrl+C`.

So after the first setup, yes, it's just `npm run dev`. That command also rebuilds the game data from `data/` each time, so edits to the dataset show up on restart.

To try the production build instead: `npm run build && npm run preview`, then open http://localhost:4173.

## How to play

1. Pick **Play today's puzzle** or an **Endless** difficulty.
2. You get a **Start** and a **Destination**. Type the name of something *directly* related to where you are now, then press **Enter** (or click it).
3. A valid link is added to your chain with a sentence explaining why it's valid. A wrong one costs a **strike** (5 strikes ends the daily puzzle).
4. Keep going until you reach the destination. Reaching it in **par** links or fewer, and quickly, gives the highest score.

Use **Undo** to remove your last link, and **Give up** to see the par path.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Local dev server |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm run build` | Production build into `dist/` (deploy to Cloudflare Pages) |
| `npm run data` | Validate `data/` and write `public/graph.json`; fails on bad data |
| `npm run report` | Dataset health: most/least connected entities, puzzles per difficulty |
| `npm run import` | Import entities in `data/seeds.json` and their links from Wikidata (needs internet) |
| `npm run import:images` | Find a free picture (photo, logo or flag) for every entity on Wikimedia Commons (needs internet) |
| `npm run verify-qids` | Check every Wikidata ID against Wikidata's labels (needs internet) |

## Layout

```
data/            seeds.json (what to import), imported/ (generated), manual.json (hand-written), blocked.json
scripts/         build-graph, graph-report, import-wikidata, import-images, verify-qids
src/core/        pure game logic: graph, BFS, validation, scoring, game reducer, puzzles, search
src/services/    I/O: loading graph.json, link checkers
src/ui/          React screens, components and hooks
tests/           Vitest unit tests
```

`src/core` never imports React or services (enforced by ESLint), so all game rules are unit-tested without a browser.

## Adding to the dataset

**From Wikidata (preferred):** add names to `data/seeds.json`, e.g. `{ "name": "Thor", "category": "mythology", "hint": "Norse god" }`. Then either:
- on GitHub: **Actions → Import from Wikidata → Run workflow** (it commits the result if tests pass), or
- locally: `npm run import`, then `npm run data && npm run report`.

The import keeps only approved kinds of facts (`src/core/wikidataRules.ts`) between entities we know, and writes an explanation for each. The workflow also finds each entity's picture on Wikimedia Commons (`data/imported/images.json`: thumbnail, author and licence; the game loads the thumbnails straight from Wikimedia).

**By hand:** for fun links Wikidata doesn't have, add to `data/manual.json` (entity `id` = its Wikidata ID, plus a one-sentence `explanation` per relationship). Hand-written links replace imported ones for the same pair.

**Blocking a link or item:** put an imported relationship's `id` in `data/rejected.json` (a JSON array), or add a too-generic Wikidata item to `data/blocked.json`.
