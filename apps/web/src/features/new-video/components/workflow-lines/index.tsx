import { useAtomValue } from '@effect/atom-react';
import { noticeAtom } from '@/core/current-job';
import { ErrorText } from '@/shared/ui/error-text';
import { Footnote } from '@/shared/ui/footnote';

type NameProps = { workflowName: string | null };

export function WorkflowName({ workflowName }: NameProps) {
  if (!workflowName) return null;
  return <Footnote>It runs your workflow “{workflowName}”.</Footnote>;
}

export function StartError({ problem }: { problem: string | null }) {
  const notice = useAtomValue(noticeAtom);
  const error = problem
    ? `The workflow cannot run yet: ${problem} Open Workflow to fix it.`
    : notice;
  if (!error) return null;
  return <ErrorText role="alert">{error}</ErrorText>;
}
