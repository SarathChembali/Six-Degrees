import { useEffect } from 'react';
import { currentNode, elapsedMs, stepsUsed } from '../../core/game';
import type { Graph } from '../../core/graph';
import type { Puzzle } from '../../core/types';
import type { LinkChecker, StepResult } from '../../core/validation';
import { EntityCard } from '../components/EntityCard';
import { PathChain } from '../components/PathChain';
import { SearchBox } from '../components/SearchBox';
import { formatTime } from '../format';
import { useGame } from '../hooks/useGame';
import { useNow } from '../hooks/useNow';
import { CompletionScreen } from './CompletionScreen';

interface Props {
  graph: Graph;
  checker: LinkChecker;
  puzzle: Puzzle;
  maxStrikes: number;
  modeLabel: string;
  onPlayAnother?: () => void;
  onMenu: () => void;
}

export function GameScreen({ graph, checker, puzzle, maxStrikes, modeLabel, onPlayAnother, onMenu }: Props) {
  const { state, guess, undo, giveUp, start } = useGame(puzzle, checker, maxStrikes);
  const now = useNow(state.status === 'playing' || state.status === 'checking');
  useEffect(start, [start]);

  const start_ = graph.getEntity(puzzle.startId)!;
  const end = graph.getEntity(puzzle.endId)!;

  if (state.status === 'completed' || state.status === 'failed') {
    return <CompletionScreen graph={graph} state={state} onPlayAnother={onPlayAnother} onMenu={onMenu} />;
  }

  const feedback = state.lastFeedback;
  const strikeCount = Number.isFinite(maxStrikes) ? maxStrikes : 0;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-center justify-between text-sm text-white/60">
        <span className="rounded-full bg-white/5 px-3 py-1 text-xs uppercase tracking-widest">{modeLabel}</span>
        <div className="flex items-center gap-5 tabular-nums">
          <span title="Connections used">🔗 {stepsUsed(state)} <span className="text-white/30">/ par {puzzle.par}</span></span>
          <span title="Time">⏱ {formatTime(elapsedMs(state, now))}</span>
          {strikeCount > 0 && (
            <span title="Strikes" className="flex gap-1">
              {Array.from({ length: strikeCount }, (_, i) => (
                <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < state.strikes ? 'bg-rose-500' : 'bg-white/15'}`} />
              ))}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <EntityCard entity={start_} label="Start" />
        <div className="hidden items-center text-2xl text-white/20 sm:flex">→</div>
        <EntityCard entity={end} label="Destination" highlight />
      </div>

      <div className="rounded-2xl border border-white/5 bg-white/[0.02] px-4 py-6">
        <PathChain graph={graph} path={state.path} edges={state.edges} endId={puzzle.endId} pending={state.pendingGuess} />
      </div>

      <div className="flex flex-col gap-2">
        <div className="text-sm text-white/50">
          From <span className="text-white">{graph.getEntity(currentNode(state))?.name}</span>, what connects next?
        </div>
        <SearchBox
          entities={graph.allEntities()}
          disabled={state.status === 'checking'}
          shakeOn={feedback && !feedback.result.ok ? feedback : null}
          onPick={(id) => void guess(id)}
        />
        <FeedbackLine graph={graph} feedback={feedback} fromName={graph.getEntity(currentNode(state))?.name ?? ''} />
      </div>

      <div className="flex justify-between">
        <button
          onClick={undo}
          disabled={state.path.length <= 1}
          className="rounded-lg px-4 py-2 text-sm text-white/60 transition hover:bg-white/5 hover:text-white disabled:opacity-30"
        >
          ↶ Undo
        </button>
        <button
          onClick={giveUp}
          className="rounded-lg px-4 py-2 text-sm text-white/40 transition hover:bg-white/5 hover:text-rose-300"
        >
          Give up
        </button>
      </div>
    </div>
  );
}

function FeedbackLine({
  graph,
  feedback,
  fromName,
}: {
  graph: Graph;
  feedback: { id: string; result: StepResult } | null;
  fromName: string;
}) {
  if (!feedback || feedback.result.ok) return <div className="h-5" />;
  const name = graph.getEntity(feedback.id)?.name ?? feedback.id;
  const messages: Record<string, string> = {
    NO_RELATIONSHIP: `✗ No known link between ${fromName} and ${name}. Strike!`,
    ALREADY_IN_PATH: `${name} is already in your chain.`,
    TOO_BROAD: `${name} is too broad to use as a connection. No strike.`,
    UNAVAILABLE: `Couldn't check that link right now. Try again. No strike.`,
    UNKNOWN_ENTITY: `Unknown entity.`,
  };
  const isStrike = feedback.result.reason === 'NO_RELATIONSHIP';
  return (
    <div role="status" className={`h-5 text-sm ${isStrike ? 'text-rose-300' : 'text-amber-200/80'}`}>
      {messages[feedback.result.reason]}
    </div>
  );
}
