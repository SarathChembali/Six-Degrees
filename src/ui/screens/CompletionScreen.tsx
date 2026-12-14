import { motion } from 'motion/react';
import { useMemo } from 'react';
import type { EntityDirectory } from '../../core/directory';
import { shortestPath } from '../../core/bfs';
import { elapsedMs, stepsUsed, type GameState } from '../../core/game';
import type { Graph } from '../../core/graph';
import { computeScore } from '../../core/scoring';
import type { Edge } from '../../core/types';
import { PathChain } from '../components/PathChain';
import { formatTime } from '../format';

interface Props {
  graph: Graph;
  directory: EntityDirectory;
  state: GameState;
  /** Endless mode: offer "Play another". Daily mode: only "Back to menu". */
  onPlayAnother?: () => void;
  onMenu: () => void;
}

export function CompletionScreen({ graph, directory, state, onPlayAnother, onMenu }: Props) {
  const won = state.status === 'completed';
  const { puzzle } = state;
  const timeMs = elapsedMs(state, state.finishedAt ?? 0);
  const score = won
    ? computeScore({ steps: stepsUsed(state), par: puzzle.par, hintsUsed: state.hintsUsed, strikes: state.strikes, timeMs })
    : null;

  const parPath = useMemo(() => shortestPath(graph, puzzle.startId, puzzle.endId) ?? [], [graph, puzzle]);
  const parEdges = useMemo(
    () => parPath.slice(1).map((id, i) => graph.getEdge(parPath[i]!, id)).filter((e): e is Edge => !!e),
    [graph, parPath],
  );

  const headline = !won
    ? 'Out of moves'
    : score!.rating === 'shortcut'
      ? 'Shortcut found! 🚀'
      : score!.rating === 'par'
        ? 'Perfect: you hit par! ⭐'
        : 'Connected!';

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="text-center"
      >
        <div className={`text-3xl font-semibold sm:text-4xl ${won ? 'text-white' : 'text-white/70'}`}>{headline}</div>
        <div className="mt-2 text-white/50">
          {directory.name(puzzle.startId)} → {directory.name(puzzle.endId)}
        </div>
      </motion.div>

      {score && (
        <motion.div
          initial="hidden"
          animate="shown"
          variants={{ shown: { transition: { staggerChildren: 0.07, delayChildren: 0.15 } } }}
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <Stat label="Score" value={String(score.total)} accent />
          <Stat label="Connections" value={`${stepsUsed(state)}`} sub={`par ${puzzle.par}`} />
          <Stat label="Time" value={formatTime(timeMs)} />
          <Stat label="Strikes · hints" value={`${state.strikes} · ${state.hintsUsed}`} />
        </motion.div>
      )}

      {score && (
        <details className="rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3 text-sm text-white/60">
          <summary className="cursor-pointer text-white/70">Score breakdown</summary>
          <dl className="mt-3 grid grid-cols-2 gap-y-1 tabular-nums">
            <dt>Base</dt><dd className="text-right">{score.base}</dd>
            <dt>Extra steps over par</dt><dd className="text-right">−{score.stepPenalty}</dd>
            <dt>Long path (over 6)</dt><dd className="text-right">−{score.lengthPenalty}</dd>
            <dt>Strikes</dt><dd className="text-right">−{score.strikePenalty}</dd>
            <dt>Hints</dt><dd className="text-right">−{score.hintPenalty}</dd>
            <dt>Speed bonus</dt><dd className="text-right">+{score.timeBonus}</dd>
            <dt>Shortcut bonus</dt><dd className="text-right">+{score.shortcutBonus}</dd>
          </dl>
        </details>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
          <h2 className="mb-4 text-center text-xs uppercase tracking-widest text-white/40">Your chain</h2>
          <PathChain directory={directory} path={state.path} edges={state.edges} />
        </section>
        <section className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 opacity-80">
          <h2 className="mb-4 text-center text-xs uppercase tracking-widest text-white/40">Par path ({puzzle.par})</h2>
          <PathChain directory={directory} path={parPath} edges={parEdges} />
        </section>
      </div>

      <div className="flex justify-center gap-3">
        {onPlayAnother && (
          <button
            onClick={onPlayAnother}
            className="rounded-xl bg-violet-500 px-6 py-3 font-medium text-white shadow-lg shadow-violet-500/30 transition hover:bg-violet-400"
          >
            Play another
          </button>
        )}
        <button
          onClick={onMenu}
          className={
            onPlayAnother
              ? 'rounded-xl border border-white/10 px-6 py-3 font-medium text-white/80 transition hover:bg-white/5'
              : 'rounded-xl bg-violet-500 px-6 py-3 font-medium text-white shadow-lg shadow-violet-500/30 transition hover:bg-violet-400'
          }
        >
          Back to menu
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <motion.div
      variants={{ hidden: { opacity: 0, y: 10 }, shown: { opacity: 1, y: 0 } }}
      className="rounded-xl border border-white/5 bg-white/[0.03] p-3 text-center"
    >
      <div className="text-[11px] uppercase tracking-widest text-white/40">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${accent ? 'text-violet-300' : 'text-white'}`}>{value}</div>
      {sub && <div className="text-xs text-white/40">{sub}</div>}
    </motion.div>
  );
}
