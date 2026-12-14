import { MAX_HINT_LEVEL } from './hints';
import { isStrike, preCheck, type StepResult } from './validation';
import type { Edge, EntityId, Puzzle } from './types';

export type GameStatus = 'ready' | 'playing' | 'checking' | 'completed' | 'failed';

export interface GameState {
  status: GameStatus;
  puzzle: Puzzle;
  path: EntityId[]; // starts as [puzzle.startId]
  edges: Edge[]; // edges.length === path.length - 1
  strikes: number;
  maxStrikes: number; // 5 for daily, Infinity for endless
  hintsUsed: number; // total hint levels revealed (each costs points)
  hintLevel: number; // 0–3 for the current position; resets when the path changes
  startedAt: number | null;
  finishedAt: number | null;
  pendingGuess: EntityId | null;
  lastFeedback: { id: EntityId; result: StepResult } | null;
}

export type GameAction =
  | { type: 'START'; now: number }
  | { type: 'GUESS'; id: EntityId; now: number }
  | { type: 'GUESS_RESULT'; id: EntityId; result: StepResult; now: number }
  | { type: 'UNDO' }
  | { type: 'HINT' }
  | { type: 'GIVE_UP'; now: number };

export function createGame(puzzle: Puzzle, maxStrikes = Infinity): GameState {
  return {
    status: 'ready',
    puzzle,
    path: [puzzle.startId],
    edges: [],
    strikes: 0,
    maxStrikes,
    hintsUsed: 0,
    hintLevel: 0,
    startedAt: null,
    finishedAt: null,
    pendingGuess: null,
    lastFeedback: null,
  };
}

export function currentNode(state: GameState): EntityId {
  return state.path[state.path.length - 1]!;
}

export function stepsUsed(state: GameState): number {
  return state.edges.length;
}

export function elapsedMs(state: GameState, now: number): number {
  if (state.startedAt === null) return 0;
  return (state.finishedAt ?? now) - state.startedAt;
}

/**
 * Pure game state machine. Time is passed in, never read, so it is deterministic.
 * Network checks happen outside: the caller dispatches GUESS, runs the LinkChecker,
 * then dispatches GUESS_RESULT.
 */
export function gameReducer(state: GameState, action: GameAction): GameState {
  if (state.status === 'completed' || state.status === 'failed') return state;

  switch (action.type) {
    case 'START':
      if (state.status !== 'ready') return state;
      return { ...state, status: 'playing', startedAt: action.now };

    case 'GUESS': {
      const s = state.status === 'ready' ? { ...state, status: 'playing' as const, startedAt: action.now } : state;
      if (s.status !== 'playing') return s;
      const rejected = preCheck(s.path, action.id);
      if (rejected) return { ...s, lastFeedback: { id: action.id, result: rejected } };
      return { ...s, status: 'checking', pendingGuess: action.id, lastFeedback: null };
    }

    case 'GUESS_RESULT': {
      // Ignore stale results (e.g. the player pressed Undo while a check was in flight).
      if (state.status !== 'checking' || state.pendingGuess !== action.id) return state;
      const base = { ...state, status: 'playing' as const, pendingGuess: null };
      const feedback = { id: action.id, result: action.result };

      if (!action.result.ok) {
        const strikes = state.strikes + (isStrike(action.result) ? 1 : 0);
        const failed = strikes >= state.maxStrikes;
        return {
          ...base,
          strikes,
          lastFeedback: feedback,
          status: failed ? 'failed' : 'playing',
          finishedAt: failed ? action.now : null,
        };
      }

      const path = [...state.path, action.id];
      const edges = [...state.edges, action.result.edge];
      const done = action.id === state.puzzle.endId;
      return {
        ...base,
        path,
        edges,
        hintLevel: 0,
        lastFeedback: feedback,
        status: done ? 'completed' : 'playing',
        finishedAt: done ? action.now : null,
      };
    }

    case 'UNDO': {
      if (state.status === 'checking') {
        return { ...state, status: 'playing', pendingGuess: null, lastFeedback: null };
      }
      if (state.status !== 'playing' || state.path.length <= 1) return state;
      return {
        ...state,
        path: state.path.slice(0, -1),
        edges: state.edges.slice(0, -1),
        hintLevel: 0,
        lastFeedback: null,
      };
    }

    case 'HINT':
      if (state.status !== 'playing' || state.hintLevel >= MAX_HINT_LEVEL) return state;
      return { ...state, hintsUsed: state.hintsUsed + 1, hintLevel: state.hintLevel + 1 };

    case 'GIVE_UP':
      if (state.status === 'ready') return state;
      return { ...state, status: 'failed', pendingGuess: null, finishedAt: action.now };
  }
}
