import type { LoopResult } from '../../services/critique-schemas';

export function loopOutcome({ ended, kept, scores, max_rounds: most }: LoopResult): string | null {
  if (ended === 'passed') return `Passed in round ${scores.length} of ${most}.`;
  if (ended === 'limit' && kept !== null) {
    const rounds = most === 1 ? 'round' : 'rounds';
    return `No round passed in ${most} ${rounds}. Kept round ${kept}, the best score.`;
  }
  return null;
}
