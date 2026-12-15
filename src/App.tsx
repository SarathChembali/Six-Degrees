import { useCallback, useEffect, useMemo, useState } from 'react';
import { EntityDirectory } from './core/directory';
import type { Graph } from './core/graph';
import { dailyPuzzle, randomPuzzle, utcDateString } from './core/puzzles';
import type { Difficulty, Entity, Puzzle } from './core/types';
import { loadGraph } from './services/dataLoader';
import { CheckLog, LoggingChecker } from './services/checkLog';
import { ChainedChecker, CuratedChecker, WikidataChecker } from './services/linkCheckers';
import { WikidataClient } from './services/wikidataClient';
import { ImageLoaderProvider, type ImageLoader } from './ui/board/images';
import { CheckLogPanel } from './ui/components/CheckLogPanel';
import { PaperButton } from './ui/components/PaperButton';
import { GameScreen } from './ui/screens/GameScreen';

const DAILY_MAX_STRIKES = 5;

/**
 * Testing mode: the "Log" button and the "why not?" lookups after dead ends. On with `npm run dev`,
 * or add ?debug to the address (it is remembered; ?debug=off turns it off again).
 */
function debugMode(): boolean {
  const flag = new URLSearchParams(window.location.search).get('debug');
  try {
    if (flag === 'off' || flag === '0') localStorage.removeItem('six-degrees-debug');
    else if (flag !== null) localStorage.setItem('six-degrees-debug', '1');
    return import.meta.env.DEV || localStorage.getItem('six-degrees-debug') === '1';
  } catch {
    return import.meta.env.DEV || (flag !== null && flag !== 'off' && flag !== '0');
  }
}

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
  const [debug] = useState(debugMode);
  const [logOpen, setLogOpen] = useState(false);
  const checkLog = useMemo(() => new CheckLog(), []);
  // Curated graph first (instant), then a live Wikidata check for anything else (design §9.2).
  // Every check is logged (console always; the panel and "why not?" lookups in testing mode).
  const checker = useMemo(
    () =>
      graph && directory
        ? new LoggingChecker(
            new ChainedChecker([new CuratedChecker(graph), new WikidataChecker(wikidata, graph, directory)]),
            checkLog,
            (id) => directory.name(id),
            debug ? (from, to) => wikidata.diagnose(from, to) : undefined,
          )
        : null,
    [graph, directory, wikidata, checkLog, debug],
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
  const loadImage = useCallback<ImageLoader>((id, category) => wikidata.image(id, category), [wikidata]);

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
    <ImageLoaderProvider value={loadImage}>
      <div className="cork min-h-screen text-ink">
        {/* Wooden frame around the board */}
        <div className="pointer-events-none fixed inset-0 z-50 border-[10px] border-cork-dark sm:border-[14px]" aria-hidden="true" />
        <header className="mx-auto flex max-w-6xl items-center justify-between px-5 pt-7 pb-4 sm:px-8">
          <button
            onClick={() => setMode({ kind: 'home' })}
            className="paper -rotate-2 px-3 py-1 font-type text-xl tracking-[0.15em] text-ink sm:text-2xl"
          >
            SIX DEGREES
          </button>
          <div className="flex items-center gap-3">
            {debug && (
              <button
                onClick={() => setLogOpen((o) => !o)}
                aria-expanded={logOpen}
                className="paper -rotate-1 bg-sticky px-3 py-1.5 font-type text-sm tracking-wider text-ink uppercase"
              >
                Log
              </button>
            )}
            {mode.kind !== 'home' && (
              <button
                onClick={() => setMode({ kind: 'home' })}
                className="paper rotate-1 bg-manila px-3 py-1.5 font-type text-sm tracking-wider text-ink uppercase"
              >
                Menu
              </button>
            )}
          </div>
        </header>
        {debug && logOpen && <CheckLogPanel log={checkLog} onClose={() => setLogOpen(false)} />}

        <main className="px-5 pb-16 sm:px-8">
          {error && <p className="paper mx-auto max-w-md p-4 text-center font-type text-string">Couldn't load the game data: {error}</p>}
          {!graph && !error && <p className="text-center font-type text-ink">Loading the case files…</p>}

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
    </ImageLoaderProvider>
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
    <div className="mx-auto flex max-w-xl flex-col items-center gap-8 pt-6 text-ink">
      <div className="paper relative -rotate-1 px-6 py-5 sm:px-8">
        <span aria-hidden="true" className="absolute -top-2 left-1/2 h-5 w-5 -translate-x-1/2 rounded-full bg-[#c62f24] shadow-[0_2px_3px_rgba(0,0,0,0.4)]" />
        <h1 className="font-hand text-3xl leading-tight sm:text-4xl">Connect anything to anything.</h1>
        <p className="mt-3 font-type text-sm leading-6 text-ink-soft">
          You get a starting point and a target. Pin a chain of real links between them: Cristiano Ronaldo →
          Portugal → European Space Agency → Moon. The fewer links, the better.
        </p>
      </div>

      <PaperButton onClick={onDaily} variant="primary" tiltDeg={1} className="w-full py-4 text-base">
        Open today's case
      </PaperButton>

      <div className="paper flex w-full rotate-1 flex-col gap-3 bg-manila p-4">
        <div className="font-type text-xs tracking-[0.25em] text-ink-soft uppercase">Endless cases</div>
        <div className="flex gap-2" role="group" aria-label="Difficulty">
          {(['easy', 'medium', 'hard'] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDifficulty(d)}
              aria-pressed={d === difficulty}
              className={`min-h-11 flex-1 border-2 px-3 font-type text-sm tracking-wider uppercase transition ${
                d === difficulty ? 'border-ink bg-paper text-ink' : 'border-transparent text-ink-soft hover:border-ink-soft/40'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        <PaperButton onClick={onEndless}>Random case</PaperButton>
      </div>

      <p className="paper -rotate-1 px-4 py-2 font-type text-xs leading-5 text-ink-soft">
        Any real link counts: if it isn't in our files, we check Wikidata. Daily case: 5 dead ends and it's over.
        Endless: no limit, but each dead end costs points. Pictures: Wikimedia Commons.
      </p>
    </div>
  );
}
