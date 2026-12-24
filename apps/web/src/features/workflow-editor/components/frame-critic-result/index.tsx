import { Footnote } from '@/shared/ui/footnote';
import { frameNotes } from '../../helpers/frame-notes';
import type { FrameCritique } from '../../services/critique-schemas';

export function FrameCriticResult({ critique }: { critique: FrameCritique }) {
  const passed = critique.frames.filter((frame) => frame.passed).length;
  return (
    <div className="grid gap-2">
      <h4 className="text-footnote m-0 font-semibold">Answer</h4>
      <p className="text-callout text-secondary m-0">
        <span className="text-score text-label font-bold">{passed}</span> of{' '}
        {critique.frames.length} frames pass
      </p>
      {frameNotes(critique).map((note) => (
        <Footnote key={note}>{note}</Footnote>
      ))}
    </div>
  );
}
