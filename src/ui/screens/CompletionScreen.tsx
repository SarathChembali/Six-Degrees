import { motion } from 'motion/react';
import { useMemo } from 'react';
import type { EntityDirectory } from '../../core/directory';
import { shortestPath } from '../../core/bfs';
import { elapsedMs, stepsUsed, type GameState } from '../../core/game';
import type { Graph } from '../../core/graph';
import { computeScore } from '../../core/scoring';
import type { Edge } from '../../core/types';
import { Board } from '../board/Board';
import { PaperButton } from '../components/PaperButton';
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

  const verdict = !won
    ? 'The trail went cold.'
    : score!.rating === 'shortcut'
      ? 'Shortcut found! You beat par.'
      : score!.rating === 'par'
        ? 'Perfect: you hit par.'
        : 'Connected.';

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <div className="flex flex-col items-center gap-3 pt-2 text-center">
        <motion.div
          initial={{ scale: 2.6, opacity: 0, rotate: -20 }}
          animate={{ scale: 1, opacity: 1, rotate: -6 }}
          transition={{ type: 'spring', stiffness: 380, damping: 14 }}
          className={`border-[5px] px-5 py-1 font-type text-4xl tracking-[0.2em] sm:text-5xl ${
            won ? 'border-string text-string' : 'border-ink text-ink'
          } bg-paper/70 shadow-[0_6px_14px_rgba(0,0,0,0.25)]`}
        >
          {won ? 'CASE CLOSED' : 'CASE COLD'}
        </motion.div>
        <div className="paper mt-2 px-4 py-2 font-type text-ink">
          {verdict} <span className="text-ink-soft">{directory.name(puzzle.startId)} → {directory.name(puzzle.endId)}</span>
        </div>
      </div>

      {score && (
        <motion.div
          initial="hidden"
          animate="shown"
          variants={{ shown: { transition: { staggerChildren: 0.08, delayChildren: 0.3 } } }}
          className="flex flex-wrap justify-center gap-4"
        >
          <Slip label="Score" value={String(score.total)} accent tiltDeg={-2} />
          <Slip label="Links" value={`${stepsUsed(state)}`} sub={`par ${puzzle.par}`} tiltDeg={1} />
          <Slip label="Time" value={formatTime(timeMs)} tiltDeg={-1} />
          <Slip label="Dead ends · tip-offs" value={`${state.strikes} · ${state.hintsUsed}`} tiltDeg={2} />
        </motion.div>
      )}

      {score && (
        <details className="index-card mx-auto w-full max-w-md px-4 py-2 font-type text-sm leading-[22px] text-ink">
          <summary className="cursor-pointer">Score breakdown</summary>
          <dl className="mt-1 grid grid-cols-2 tabular-nums">
            <dt>Base</dt><dd className="text-right">{score.base}</dd>
            <dt>Extra links over par</dt><dd className="text-right">−{score.stepPenalty}</dd>
            <dt>Long chain (over 6)</dt><dd className="text-right">−{score.lengthPenalty}</dd>
            <dt>Dead ends</dt><dd className="text-right">−{score.strikePenalty}</dd>
            <dt>Tip-offs</dt><dd className="text-right">−{score.hintPenalty}</dd>
            <dt>Speed bonus</dt><dd className="text-right">+{score.timeBonus}</dd>
            <dt>Shortcut bonus</dt><dd className="text-right">+{score.shortcutBonus}</dd>
          </dl>
        </details>
      )}

      <section aria-label="Your chain" className="flex flex-col items-center gap-2">
        <h2 className="paper -rotate-1 bg-manila px-3 py-1 font-type text-xs tracking-[0.25em] text-ink uppercase">Your board</h2>
        <Board id="yours" directory={directory} path={state.path} edges={state.edges} size="sm" />
      </section>

      <section aria-label="Par path" className="flex flex-col items-center gap-2">
        <h2 className="paper rotate-1 bg-manila px-3 py-1 font-type text-xs tracking-[0.25em] text-ink uppercase">
          The shortest known route ({puzzle.par} links)
        </h2>
        <Board id="par" directory={directory} path={parPath} edges={parEdges} size="sm" />
      </section>

      <div className="flex justify-center gap-4 pb-4">
        {onPlayAnother && (
          <PaperButton onClick={onPlayAnother} variant="primary" tiltDeg={-1}>
            Play another
          </PaperButton>
        )}
        <PaperButton onClick={onMenu} variant={onPlayAnother ? 'plain' : 'primary'} tiltDeg={1}>
          Back to menu
        </PaperButton>
      </div>
    </div>
  );
}

function Slip({ label, value, sub, accent, tiltDeg }: { label: string; value: string; sub?: string; accent?: boolean; tiltDeg: number }) {
  return (
    <motion.div
      variants={{ hidden: { opacity: 0, y: -12 }, shown: { opacity: 1, y: 0 } }}
      style={{ rotate: tiltDeg }}
      className="paper min-w-32 px-4 py-2 text-center font-type text-ink"
    >
      <div className="text-[10px] tracking-[0.2em] text-ink-soft uppercase">{label}</div>
      <div className={`mt-1 text-3xl tabular-nums ${accent ? 'text-string' : ''}`}>{value}</div>
      {sub && <div className="text-xs text-ink-soft">{sub}</div>}
    </motion.div>
  );
}
