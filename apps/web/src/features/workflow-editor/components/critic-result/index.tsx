import { Footnote } from '@/shared/ui/footnote';
import { loopOutcome } from '../../helpers/loop-outcome';
import { problemLine } from '../../helpers/problem-line';
import type { ScriptCritique } from '../../services/critique-schemas';

export function CriticResult({ critique }: { critique: ScriptCritique }) {
  const verdict = `${critique.passed ? 'Passes' : 'Below'} the pass score of ${critique.pass_score}.`;
  return (
    <div className="grid gap-2">
      <h4 className="text-footnote m-0 font-semibold">Answer</h4>
      <p className="text-callout text-secondary m-0">
        <span className="text-score text-label font-bold">{critique.score}</span> of 10
      </p>
      <Footnote>
        {verdict} Weakest: scene {critique.weakest_scene}.
      </Footnote>
      {critique.loop && (
        <Footnote>
          {loopOutcome(critique.loop)} Scores by round: {critique.loop.scores.join(', ')}.
        </Footnote>
      )}
      {critique.problems?.map(problemLine).map((line) => (
        <Footnote key={line}>{line}</Footnote>
      ))}
      <p className="text-callout leading-notes m-0 whitespace-pre-line">{critique.notes}</p>
    </div>
  );
}
