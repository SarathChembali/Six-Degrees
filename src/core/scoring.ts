/** All tuning knobs in one place (design doc §9.3). */
export const SCORING = {
  base: 1000,
  perExtraStep: 150,
  longPathThreshold: 6,
  perLongStep: 100,
  perHint: 100,
  perStrike: 50,
  maxTimeBonus: 200,
  timeBonusWindowSec: 300,
  perShortcutStep: 100,
  completionFloor: 100,
} as const;

export interface ScoreInput {
  steps: number; // connections used = path length - 1
  par: number;
  hintsUsed: number;
  strikes: number;
  timeMs: number;
}

export interface ScoreBreakdown {
  base: number;
  stepPenalty: number;
  lengthPenalty: number;
  hintPenalty: number;
  strikePenalty: number;
  timeBonus: number;
  shortcutBonus: number;
  total: number;
  rating: 'shortcut' | 'par' | 'over';
}

export function computeScore(input: ScoreInput): ScoreBreakdown {
  const S = SCORING;
  const seconds = Math.max(0, input.timeMs) / 1000;
  const extraSteps = Math.max(0, input.steps - input.par);
  const longSteps = Math.max(0, input.steps - S.longPathThreshold);

  const stepPenalty = S.perExtraStep * extraSteps;
  const lengthPenalty = S.perLongStep * longSteps;
  const hintPenalty = S.perHint * input.hintsUsed;
  const strikePenalty = S.perStrike * input.strikes;
  const timeBonus = Math.round(S.maxTimeBonus * Math.max(0, 1 - seconds / S.timeBonusWindowSec));
  const shortcutBonus = input.steps < input.par ? S.perShortcutStep * (input.par - input.steps) : 0;

  const afterPenalties = Math.max(
    S.completionFloor,
    S.base - stepPenalty - lengthPenalty - hintPenalty - strikePenalty,
  );

  return {
    base: S.base,
    stepPenalty,
    lengthPenalty,
    hintPenalty,
    strikePenalty,
    timeBonus,
    shortcutBonus,
    total: afterPenalties + timeBonus + shortcutBonus,
    rating: input.steps < input.par ? 'shortcut' : input.steps === input.par ? 'par' : 'over',
  };
}
