import type { Workflow } from '../../types';
import { meaning } from '../identity';

export type Edits = {
  topic: string | null;
  workflow: Workflow | null;
  past: (Workflow | null)[];
  future: (Workflow | null)[];
  key: string | null;
};

export const NO_EDITS: Edits = { topic: null, workflow: null, past: [], future: [], key: null };

export function change(edits: Edits, workflow: Workflow | null, key: string | null = null): Edits {
  const sameChange = key !== null && key === edits.key;
  const past = sameChange ? edits.past : [...edits.past, edits.workflow];
  return { ...edits, workflow, past, future: [], key };
}

export function undo(edits: Edits): Edits {
  const [workflow] = edits.past.slice(-1);
  if (workflow === undefined) return edits;
  return {
    ...edits,
    workflow,
    past: edits.past.slice(0, -1),
    future: [edits.workflow, ...edits.future],
    key: null,
  };
}

export function redo(edits: Edits): Edits {
  const [workflow, ...future] = edits.future;
  if (workflow === undefined) return edits;
  return { ...edits, workflow, past: [...edits.past, edits.workflow], future, key: null };
}

export function settle(edits: Edits, own: Workflow, name: string): Edits {
  function named(workflow: Workflow | null) {
    return { ...(workflow ?? own), name };
  }
  return {
    ...edits,
    workflow: named(edits.workflow),
    past: edits.past.map(named),
    future: edits.future.map(named),
    key: null,
  };
}

export function edited(own: Workflow, { topic, workflow }: Edits): Workflow {
  const current = workflow ?? own;
  if (topic === null) return current;
  const nodes = current.nodes.map((node) =>
    node.type === 'topic' ? { ...node, params: { ...node.params, text: topic.trim() } } : node,
  );
  return { ...current, nodes };
}

export function isChanged(edits: Edits, own: Workflow | null, jobTopic: string | null): boolean {
  const topicChanged =
    jobTopic !== null && edits.topic !== null && edits.topic.trim() !== jobTopic.trim();
  return topicChanged || (own !== null && !runsTheSame(own, edits.workflow ?? own));
}

function runsTheSame(a: Workflow, b: Workflow): boolean {
  return meaning(a) === meaning(b);
}

export function restart(edits: Edits, workflow: Workflow | null, jobTopic: string | null): Edits {
  const fresh = { ...NO_EDITS, topic: edits.topic ?? jobTopic };
  return workflow ? change(fresh, workflow) : fresh;
}

export function discard(edits: Edits, jobTopic: string | null): Edits {
  return { ...change(edits, null), topic: jobTopic === null ? edits.topic : null };
}
