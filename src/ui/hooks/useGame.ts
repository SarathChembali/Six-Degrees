import { useCallback, useEffect, useReducer, useRef } from 'react';
import { createGame, gameReducer, type GameState } from '../../core/game';
import type { EntityId, Puzzle } from '../../core/types';
import type { LinkChecker } from '../../core/validation';
import { preCheck } from '../../core/validation';

/** Connects the pure reducer to a (possibly async) LinkChecker. */
export function useGame(puzzle: Puzzle, checker: LinkChecker, maxStrikes: number) {
  const [state, dispatch] = useReducer(gameReducer, undefined, () => createGame(puzzle, maxStrikes));
  const stateRef = useRef<GameState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const guess = useCallback(
    async (id: EntityId) => {
      const s = stateRef.current;
      if (s.status !== 'playing' && s.status !== 'ready') return;
      dispatch({ type: 'GUESS', id, now: Date.now() });
      if (preCheck(s.path, id)) return; // reducer already recorded the feedback
      const from = s.path[s.path.length - 1]!;
      const result = await checker.check(from, id);
      dispatch({ type: 'GUESS_RESULT', id, result, now: Date.now() });
    },
    [checker],
  );

  const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
  const giveUp = useCallback(() => dispatch({ type: 'GIVE_UP', now: Date.now() }), []);
  const start = useCallback(() => dispatch({ type: 'START', now: Date.now() }), []);
  const hint = useCallback(() => dispatch({ type: 'HINT' }), []);

  return { state, guess, undo, giveUp, start, hint };
}
