# Six Degrees

Connect two seemingly unrelated things through a chain of real, explainable links, using as few links as you can.

> Cristiano Ronaldo → Portugal → European Space Agency → Moon

The design (HLD + LLD) is in [`docs/DESIGN.md`](docs/DESIGN.md).

## Status: Phase 1 (playable prototype)

- Daily puzzle (same for everyone per UTC date, 5 strikes) and Endless mode (easy / medium / hard)
- Search across all entities; wrong links cost a strike; every valid link shows why it's valid
- Par (shortest path in the curated graph, via BFS), timer, score, completion screen with your chain vs the par path
- Curated dataset: 61 entities, 99 relationships (`data/manual.json`)

Not yet: hints, animations polish, live Wikidata checking (Phase 2), saved progress and sharing (Phase 3), leaderboards (Phase 4).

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
| `npm run verify-qids` | Check every Wikidata ID against Wikidata's labels (needs internet) |

## Layout

```
data/            hand-written dataset (manual.json); Wikidata imports come in Phase 2
scripts/         build-graph, graph-report, verify-qids
src/core/        pure game logic: graph, BFS, validation, scoring, game reducer, puzzles, search
src/services/    I/O: loading graph.json, link checkers
src/ui/          React screens, components and hooks
tests/           Vitest unit tests
```

`src/core` never imports React or services (enforced by ESLint), so all game rules are unit-tested without a browser.

## Adding to the dataset

Add entities and relationships to `data/manual.json`. Each entity's `id` is its Wikidata ID (find it on wikidata.org), and each relationship needs a one-sentence `explanation`. Then run `npm run data` (validation) and `npm run report` (connectivity).
