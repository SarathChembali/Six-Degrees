import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo } from 'react';
import type { EntityDirectory } from '../../core/directory';
import { currentNode, elapsedMs, stepsUsed } from '../../core/game';
import type { Graph } from '../../core/graph';
import { MAX_HINT_LEVEL, nextHint, type Hint } from '../../core/hints';
import { SCORING } from '../../core/scoring';
import type { Entity, Puzzle } from '../../core/types';
import type { LinkChecker, StepResult } from '../../core/validation';
import { Board } from '../board/Board';
import { Polaroid } from '../board/Polaroid';
import { PaperButton } from '../components/PaperButton';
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
  const here = directory.name(currentNode(state));
  const target = directory.get(puzzle.endId)!;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      {/* Case file header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="paper -rotate-1 bg-manila px-4 py-2 font-type text-ink">
          <div className="text-[11px] tracking-[0.25em] text-ink-soft uppercase">Case file · {modeLabel}</div>
          <div className="mt-0.5 text-sm sm:text-base">
            {directory.name(puzzle.startId)} <span className="text-string">→</span> {target.name}
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-4">
          <div className="paper rotate-1 px-4 py-2 font-type text-sm leading-6 text-ink tabular-nums">
            <div>
              LINKS {stepsUsed(state)} <span className="text-ink-soft">· PAR {puzzle.par}</span>
            </div>
            <div>TIME {formatTime(elapsedMs(state, now))}</div>
          </div>
          <DeadEnds used={state.strikes} max={maxStrikes} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
        {/* The target, then tip-offs: first on a phone, on the right on a desktop. */}
        <aside className="flex flex-row items-start gap-5 lg:order-last lg:flex-col lg:items-center">
          <Polaroid entity={target} size="lg" label="Target" stamp="wanted" />
          <HintNote hint={hintInfo} level={state.hintLevel} directory={directory} currentId={currentNode(state)} />
        </aside>

        <section aria-label="Your chain" className="min-h-64">
          <Board directory={directory} path={state.path} edges={state.edges} pending={state.pendingGuess} open />
        </section>
      </div>

      {/* Input strip: sticks to the bottom so it's always in reach while the board grows. */}
      <div className="sticky bottom-3 z-30 flex flex-col gap-2 sm:bottom-5">
        <AnimatePresence>
          <FeedbackNote key={feedback ? `${feedback.id}-${state.strikes}` : 'none'} directory={directory} feedback={feedback} fromName={here} />
        </AnimatePresence>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
          <div className="paper flex flex-1 flex-col gap-1 px-4 py-2">
            <label htmlFor="next-lead" className="truncate font-type text-[11px] tracking-[0.18em] text-ink-soft uppercase">
              From {here}, who or what is connected?
            </label>
            <SearchBox
              inputId="next-lead"
              entities={graph.allEntities()}
              searchRemote={searchRemote}
              disabled={state.status === 'checking'}
              shakeOn={feedback && !feedback.result.ok ? feedback : null}
              onPick={pick}
            />
          </div>
          <div className="flex gap-2 sm:gap-3">
            <PaperButton onClick={undo} disabled={state.path.length <= 1} tiltDeg={-1} className="flex-1 sm:flex-none">
              Undo
            </PaperButton>
            <PaperButton
              onClick={hint}
              disabled={!hintInfo || state.hintLevel >= MAX_HINT_LEVEL || state.status !== 'playing'}
              tiltDeg={1}
              className="flex-1 sm:flex-none"
            >
              Tip-off <span className="text-ink-soft">−{SCORING.perHint}</span>
            </PaperButton>
            <PaperButton onClick={giveUp} tiltDeg={-1} variant="danger" className="flex-1 sm:flex-none">
              Give up
            </PaperButton>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Wrong guesses as red-ink X marks on a slip (daily), or a running count (endless). */
function DeadEnds({ used, max }: { used: number; max: number }) {
  const limited = Number.isFinite(max);
  return (
    <div className="paper -rotate-2 px-4 py-2 font-type text-ink" aria-label={limited ? `${used} of ${max} dead ends used` : `${used} dead ends`}>
      <div className="text-[11px] tracking-[0.2em] text-ink-soft">DEAD ENDS</div>
      {limited ? (
        <div className="mt-1 flex gap-2" aria-hidden="true">
          {Array.from({ length: max }, (_, i) => (
            <svg key={i} width="22" height="22" viewBox="0 0 22 22">
              <rect x="1" y="1" width="20" height="20" fill="none" stroke="#8a7a62" strokeWidth="1.5" />
              {i < used && (
                <motion.path
                  d="M4 4 L18 18 M18 4 L4 18"
                  stroke="#b3261e"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.3 }}
                />
              )}
            </svg>
          ))}
        </div>
      ) : (
        <div className="mt-0.5 text-xl text-string tabular-nums">{used}</div>
      )}
    </div>
  );
}

/** Tip-offs as a sticky note from an informant. */
function HintNote({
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
    <motion.div
      key={level}
      role="status"
      initial={{ opacity: 0, scale: 0.8, rotate: -8 }}
      animate={{ opacity: 1, scale: 1, rotate: 2 }}
      transition={{ type: 'spring', stiffness: 300, damping: 16 }}
      className="min-w-0 flex-1 bg-sticky p-3 font-hand text-base leading-snug text-ink shadow-[0_6px_12px_rgba(0,0,0,0.3)] sm:max-w-60 sm:text-lg lg:w-full lg:max-w-none"
    >
      <div className="mb-1 font-type text-[10px] tracking-[0.2em] text-ink-soft">TIP-OFF {level}/{MAX_HINT_LEVEL}</div>
      {text.charAt(0).toUpperCase() + text.slice(1)}
    </motion.div>
  );
}

function FeedbackNote({
  directory,
  feedback,
  fromName,
}: {
  directory: EntityDirectory;
  feedback: { id: string; result: StepResult } | null;
  fromName: string;
}) {
  if (!feedback || feedback.result.ok) return null;
  const name = directory.name(feedback.id);
  const problem = feedback.result.trace?.find((t) => t.outcome === 'unavailable')?.problem;
  const messages: Record<string, string> = {
    NO_RELATIONSHIP: `No known link between ${fromName} and ${name}.`,
    ALREADY_IN_PATH: `${name} is already on the board.`,
    TOO_BROAD: `${name} is too broad to count as a lead. No strike.`,
    UNAVAILABLE: `Couldn't check that lead right now${problem ? ` (${problem})` : ''}. Try again. No strike.`,
    UNKNOWN_ENTITY: `Unknown entity.`,
  };
  const isStrike = feedback.result.reason === 'NO_RELATIONSHIP';
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="paper flex items-center gap-3 self-start px-4 py-2 font-type text-sm text-ink"
    >
      {isStrike && (
        <motion.span
          initial={{ scale: 2, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 15 }}
          className="-rotate-6 border-2 border-string px-1.5 text-xs tracking-[0.2em] text-string"
        >
          DEAD END
        </motion.span>
      )}
      {messages[feedback.result.reason]}
    </motion.div>
  );
}
