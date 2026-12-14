import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo } from 'react';
import type { EntityDirectory } from '../../core/directory';
import { currentNode, elapsedMs, stepsUsed } from '../../core/game';
import type { Graph } from '../../core/graph';
import { MAX_HINT_LEVEL, nextHint, type Hint } from '../../core/hints';
import { SCORING } from '../../core/scoring';
import type { Entity, Puzzle } from '../../core/types';
import type { LinkChecker, StepResult } from '../../core/validation';
import { EntityCard } from '../components/EntityCard';
import { PathChain } from '../components/PathChain';
import { SearchBox } from '../components/SearchBox';
import { CATEGORY_STYLE, formatTime } from '../format';
import { useGame } from '../hooks/useGame';
import { useNow } from '../hooks/useNow';
import { CompletionScreen } from './CompletionScreen';

interface Props {
  graph: Graph;
  directory: EntityDirectory;
  checker: LinkChecker;
  searchRemote?: (query: string) => Promise<Entity[]>;
  puzzle: Puzzle;
  maxStrikes: number;
  modeLabel: string;
  onPlayAnother?: () => void;
  onMenu: () => void;
}

export function GameScreen(props: Props) {
  const { graph, directory, checker, searchRemote, puzzle, maxStrikes, modeLabel, onPlayAnother, onMenu } = props;
  const { state, guess, undo, giveUp, start, hint } = useGame(puzzle, checker, maxStrikes);
  const now = useNow(state.status === 'playing' || state.status === 'checking');
  useEffect(start, [start]);

  const hintInfo = useMemo(() => nextHint(graph, state.path, puzzle.endId), [graph, state.path, puzzle.endId]);
  const pick = useCallback(
    (entity: Entity) => {
      directory.add(entity);
      void guess(entity.id);
    },
    [directory, guess],
  );

  if (state.status === 'completed' || state.status === 'failed') {
    return (
      <CompletionScreen graph={graph} directory={directory} state={state} onPlayAnother={onPlayAnother} onMenu={onMenu} />
    );
  }

  const feedback = state.lastFeedback;
  const strikeCount = Number.isFinite(maxStrikes) ? maxStrikes : 0;
  const here = directory.name(currentNode(state));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-center justify-between text-sm text-white/60">
        <span className="rounded-full bg-white/5 px-3 py-1 text-xs uppercase tracking-widest">{modeLabel}</span>
        <div className="flex items-center gap-5 tabular-nums">
          <span title="Connections used">
            🔗 {stepsUsed(state)} <span className="text-white/30">/ par {puzzle.par}</span>
          </span>
          <span title="Time">⏱ {formatTime(elapsedMs(state, now))}</span>
          {strikeCount > 0 && (
            <span title="Strikes" className="flex gap-1">
              {Array.from({ length: strikeCount }, (_, i) => (
                <motion.span
                  key={i}
                  animate={i < state.strikes ? { scale: [1.6, 1] } : { scale: 1 }}
                  className={`h-2.5 w-2.5 rounded-full ${i < state.strikes ? 'bg-rose-500' : 'bg-white/15'}`}
                />
              ))}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <EntityCard entity={directory.get(puzzle.startId)!} label="Start" />
        <div className="hidden items-center text-2xl text-white/20 sm:flex">→</div>
        <EntityCard entity={directory.get(puzzle.endId)!} label="Destination" highlight />
      </div>

      <div className="rounded-2xl border border-white/5 bg-white/[0.02] px-4 py-6">
        <PathChain directory={directory} path={state.path} edges={state.edges} pending={state.pendingGuess} open />
      </div>

      <div className="flex flex-col gap-2">
        <div className="text-sm text-white/50">
          From <span className="text-white">{here}</span>, what connects next?
        </div>
        <SearchBox
          entities={graph.allEntities()}
          searchRemote={searchRemote}
          disabled={state.status === 'checking'}
          shakeOn={feedback && !feedback.result.ok ? feedback : null}
          onPick={pick}
        />
        <FeedbackLine directory={directory} feedback={feedback} fromName={here} />
        <HintLine hint={hintInfo} level={state.hintLevel} directory={directory} currentId={currentNode(state)} />
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          onClick={undo}
          disabled={state.path.length <= 1}
          className="rounded-lg px-4 py-2 text-sm text-white/60 transition hover:bg-white/5 hover:text-white disabled:opacity-30"
        >
          ↶ Undo
        </button>
        <button
          onClick={hint}
          disabled={!hintInfo || state.hintLevel >= MAX_HINT_LEVEL || state.status !== 'playing'}
          className="rounded-lg border border-white/10 px-4 py-2 text-sm text-white/70 transition hover:bg-white/5 hover:text-white disabled:opacity-30"
        >
          💡 Hint <span className="text-white/35">−{SCORING.perHint}</span>
        </button>
        <button onClick={giveUp} className="rounded-lg px-4 py-2 text-sm text-white/40 transition hover:bg-white/5 hover:text-rose-300">
          Give up
        </button>
      </div>
    </div>
  );
}

function HintLine({
  hint,
  level,
  directory,
  currentId,
}: {
  hint: Hint | null;
  level: number;
  directory: EntityDirectory;
  currentId: string;
}) {
  if (!hint || level === 0) return null;
  const from = hint.fromId === currentId ? '' : `Back at ${directory.name(hint.fromId)}: `;
  const category = CATEGORY_STYLE[hint.category].label.toLowerCase();
  const article = /^[aeiou]/.test(category) ? 'an' : 'a';
  const text =
    level === 1
      ? `${from}try ${article} ${category}.`
      : level === 2
        ? `${from}try ${article} ${category} starting with “${hint.firstLetter}”.`
        : `${from}try ${hint.name}.`;
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={level}
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-lg border border-amber-300/20 bg-amber-300/5 px-3 py-2 text-sm text-amber-100/90"
      >
        💡 {text.charAt(0).toUpperCase() + text.slice(1)}
      </motion.div>
    </AnimatePresence>
  );
}

function FeedbackLine({
  directory,
  feedback,
  fromName,
}: {
  directory: EntityDirectory;
  feedback: { id: string; result: StepResult } | null;
  fromName: string;
}) {
  if (!feedback || feedback.result.ok) return <div className="h-5" />;
  const name = directory.name(feedback.id);
  const messages: Record<string, string> = {
    NO_RELATIONSHIP: `✗ No known link between ${fromName} and ${name}. Strike!`,
    ALREADY_IN_PATH: `${name} is already in your chain.`,
    TOO_BROAD: `${name} is too broad to count as a connection. No strike.`,
    UNAVAILABLE: `Couldn't check that link right now. Try again. No strike.`,
    UNKNOWN_ENTITY: `Unknown entity.`,
  };
  const isStrike = feedback.result.reason === 'NO_RELATIONSHIP';
  return (
    <div role="status" className={`min-h-5 text-sm ${isStrike ? 'text-rose-300' : 'text-amber-200/80'}`}>
      {messages[feedback.result.reason]}
    </div>
  );
}
