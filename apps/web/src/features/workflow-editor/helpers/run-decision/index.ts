import type { Draft } from '@/core/api';
import type { Workflow } from '@/core/workflow-draft';

export type RunDecision =
  | { readonly kind: 'open-step'; readonly step: string }
  | { readonly kind: 'open-library' }
  | { readonly kind: 'ask-topic'; readonly step: string }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'send'; readonly topic: string; readonly workflow: Draft | null };

type Canvas = {
  readonly workflow: Workflow;
  readonly unready: string | null;
  readonly problem: string | null;
  readonly topic: string;
  readonly sent: Draft | null;
};

export function runDecision({ workflow, unready, problem, topic, sent }: Canvas): RunDecision {
  if (unready) return { kind: 'open-step', step: unready };
  if (workflow.nodes.length === 0) return { kind: 'open-library' };
  const topicStep = workflow.nodes.find(({ type }) => type === 'topic');
  if (!topic.trim() && topicStep) return { kind: 'ask-topic', step: topicStep.id };
  if (problem) return { kind: 'blocked' };
  return { kind: 'send', topic: topic.trim(), workflow: sent };
}
