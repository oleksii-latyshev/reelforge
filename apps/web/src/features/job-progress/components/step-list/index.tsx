import type { Step, StepStatus } from '@/core/api';
import { stepDetail, stepFill, stepTitle } from '@/core/current-job';
import { ProgressBar } from '@/shared/ui/progress-bar';

const TONES: Record<StepStatus, 'active' | 'done' | 'failed'> = {
  pending: 'active',
  running: 'active',
  waiting: 'active',
  done: 'done',
  skipped: 'done',
  failed: 'failed',
};

export function StepList({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className="grid-steps compact:grid-cols-1 m-0 grid list-none gap-2 p-0">
      {steps.map((step) => (
        <li key={step.name} className="grid content-start gap-1.5">
          <span className="text-caption font-semibold" id={`step-${step.name}`}>
            {stepTitle(step.name)}
          </span>
          <ProgressBar
            tone={TONES[step.status]}
            value={stepFill(step)}
            aria-labelledby={`step-${step.name}`}
            aria-describedby={`step-${step.name}-detail`}
          />
          <span className="text-caption text-secondary" id={`step-${step.name}-detail`}>
            {stepDetail(step)}
          </span>
        </li>
      ))}
    </ol>
  );
}
