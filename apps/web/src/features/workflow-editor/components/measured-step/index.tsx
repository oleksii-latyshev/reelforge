import type { Step } from '@/core/api';
import { formatMemory, formatSeconds } from '@/shared/helpers/format';

export function MeasuredStep({ step }: { step: Step }) {
  if (step.seconds === null && step.peak_memory_mb === null) return null;
  return (
    <dl className="text-footnote m-0">
      {step.seconds !== null && <Row term="Time" value={formatSeconds(step.seconds)} />}
      {step.peak_memory_mb !== null && (
        <Row term="Peak memory" value={formatMemory(step.peak_memory_mb)} />
      )}
    </dl>
  );
}

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="border-separator flex justify-between border-t py-2">
      <dt className="text-secondary">{term}</dt>
      <dd className="m-0 tabular-nums">{value}</dd>
    </div>
  );
}
