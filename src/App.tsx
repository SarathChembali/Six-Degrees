import { useCallback, useEffect, useMemo, useState } from 'react';
import { EntityDirectory } from './core/directory';
import type { Graph } from './core/graph';
import { dailyPuzzle, randomPuzzle, utcDateString } from './core/puzzles';
import type { Difficulty, Entity, Puzzle } from './core/types';
import { loadGraph } from './services/dataLoader';
import { ChainedChecker, CuratedChecker, WikidataChecker } from './services/linkCheckers';
import { WikidataClient } from './services/wikidataClient';
import { GameScreen } from './ui/screens/GameScreen';

const DAILY_MAX_STRIKES = 5;

type Mode = { kind: 'home' } | { kind: 'daily'; puzzle: Puzzle } | { kind: 'endless'; puzzle: Puzzle };

export default function App() {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'home' });
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');

  useEffect(() => {
    loadGraph().then(setGraph, (e: unknown) => setError(String(e)));
  }, []);

  const wikidata = useMemo(() => new WikidataClient(), []);
  const directory = useMemo(() => (graph ? new EntityDirectory(graph) : null), [graph]);
  // Curated graph first (instant), then a live Wikidata check for anything else (design §9.2).
  const checker = useMemo(
    () =>
      graph && directory
        ? new ChainedChecker([new CuratedChecker(graph), new WikidataChecker(wikidata, graph, directory)])
        : null,
    [graph, directory, wikidata],
  );
  const searchRemote = useCallback(
    async (query: string): Promise<Entity[]> =>
      (await wikidata.search(query)).map((r) => ({
        id: r.id,
        name: r.label,
        aliases: [],
        category: 'other',
        description: r.description,
        hub: false,
      })),
    [wikidata],
  );

  const playDaily = () => {
    const puzzle = graph && dailyPuzzle(graph, utcDateString(Date.now()));
    if (puzzle) setMode({ kind: 'daily', puzzle });
  };
  const playEndless = (d: Difficulty = difficulty) => {
    const seed = Math.floor(Math.random() * 2 ** 32);
    const puzzle = graph && randomPuzzle(graph, seed, d);
    if (puzzle) setMode({ kind: 'endless', puzzle });
  };

  return (
    <div className="min-h-screen bg-[#0B0D12] bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.15),transparent_60%)] text-white">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-5">
        <button onClick={() => setMode({ kind: 'home' })} className="text-lg font-semibold tracking-tight">
          Six <span className="text-violet-400">Degrees</span>
        </button>
        {mode.kind !== 'home' && (
          <button onClick={() => setMode({ kind: 'home' })} className="text-sm text-white/50 hover:text-white">
            Menu
          </button>
        )}
      </header>

      <main className="px-4 pb-16">
        {error && <p className="text-center text-rose-300">Couldn't load the game data: {error}</p>}
        {!graph && !error && <p className="text-center text-white/40">Loading…</p>}

        {graph && checker && directory && mode.kind === 'home' && (
          <Home difficulty={difficulty} setDifficulty={setDifficulty} onDaily={playDaily} onEndless={() => playEndless()} />
        )}

        {graph && checker && directory && mode.kind !== 'home' && (
          <GameScreen
            key={mode.puzzle.id}
            graph={graph}
            directory={directory}
            checker={checker}
            searchRemote={searchRemote}
            puzzle={mode.puzzle}
            maxStrikes={mode.kind === 'daily' ? DAILY_MAX_STRIKES : Infinity}
            modeLabel={mode.kind === 'daily' ? `Daily · ${mode.puzzle.id.replace('daily-', '')}` : `Endless · ${mode.puzzle.difficulty}`}
            onPlayAnother={mode.kind === 'endless' ? () => playEndless() : undefined}
            onMenu={() => setMode({ kind: 'home' })}
          />
        )}
      </main>
    </div>
  );
}

function Home({
  difficulty,
  setDifficulty,
  onDaily,
  onEndless,
}: {
  difficulty: Difficulty;
  setDifficulty: (d: Difficulty) => void;
  onDaily: () => void;
  onEndless: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-8 pt-10 text-center">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Connect anything to <span className="text-violet-400">anything</span>.
        </h1>
        <p className="mt-4 text-white/55">
          You get a start and a destination. Link them through things that are directly related:
          Cristiano Ronaldo → Portugal → European Space Agency → Moon. Use as few links as you can.
        </p>
      </div>

      <button
        onClick={onDaily}
        className="w-full rounded-2xl bg-violet-500 px-6 py-4 text-lg font-medium shadow-lg shadow-violet-500/30 transition hover:bg-violet-400"
      >
        Play today's puzzle
      </button>

      <div className="flex w-full flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="text-sm text-white/60">Endless mode</div>
        <div className="flex gap-2">
          {(['easy', 'medium', 'hard'] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDifficulty(d)}
              className={`flex-1 rounded-lg px-3 py-2 text-sm capitalize transition ${
                d === difficulty ? 'bg-white/15 text-white' : 'text-white/50 hover:bg-white/5'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        <button onClick={onEndless} className="rounded-lg border border-white/10 px-4 py-2 transition hover:bg-white/5">
          Random puzzle
        </button>
      </div>

      <p className="text-xs text-white/30">
        Any real connection counts: if it isn't in our data, we check Wikidata. Daily puzzle: 5 wrong guesses and it's over. Endless: no limit, but each strike costs points.
      </p>
    </div>
  );
}
