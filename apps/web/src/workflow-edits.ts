// What the user changed before a run: the topic, and the workflow with its Undo history. Pure.

import type { NodeType, Workflow } from './api.js';
import { stepName } from './workflow-graph.js';

export type Edits = {
  /** Null while the topic is as it was. */
  topic: string | null;
  /** The changed workflow; null is the job's own, here and in the history. */
  workflow: Workflow | null;
  past: (Workflow | null)[];
  future: (Workflow | null)[];
  /** Changes in a row with the same key are one step of Undo. */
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

/**
 * The same changes when the workflow under them is replaced or renamed: after Save, or when the
 * saved one is deleted. `own` is the one they were made on.
 */
export function settle(edits: Edits, own: Workflow, name: string): Edits {
  const named = (workflow: Workflow | null) => ({ ...(workflow ?? own), name });
  return {
    ...edits,
    workflow: named(edits.workflow),
    past: edits.past.map(named),
    future: edits.future.map(named),
    key: null,
  };
}

/** The workflow on screen: changed or not, with the topic in every topic step. */
export function edited(own: Workflow, { topic, workflow }: Edits): Workflow {
  const current = workflow ?? own;
  if (topic === null) return current;
  const nodes = current.nodes.map((node) =>
    node.type === 'topic' ? { ...node, params: { ...node.params, text: topic.trim() } } : node,
  );
  return { ...current, nodes };
}

/** Whether a run would differ from the job on screen (null: from the default workflow). */
export function isChanged(edits: Edits, own: Workflow | null, jobTopic: string | null): boolean {
  const topicChanged =
    jobTopic !== null && edits.topic !== null && edits.topic.trim() !== jobTopic.trim();
  return topicChanged || (own !== null && !runsTheSame(own, edits.workflow ?? own));
}

/** Where the steps stand, and the order they were added in, do not matter for a run. */
function runsTheSame(a: Workflow, b: Workflow): boolean {
  return meaning(a) === meaning(b);
}

/** What a run depends on, as text: equal for workflows that run the same. */
export function meaning({ nodes, edges }: Workflow): string {
  const steps = nodes.map(({ id, type, params }) => {
    const set = Object.entries(params)
      .filter(([name]) => type !== 'topic' || name !== 'text')
      // The API trims texts.
      .map(([name, value]) => [name, typeof value === 'string' ? value.trim() : value] as const);
    return JSON.stringify([id, type, set.sort(([x], [y]) => x.localeCompare(y))]);
  });
  const arrows = edges.map(({ from, to, max_rounds }) => JSON.stringify([from, to, max_rounds]));
  return JSON.stringify([steps.sort(), arrows.sort()]);
}

/** One line naming the steps that leave this Mac, or null when everything runs locally. */
export function cloudNote(workflow: Workflow, types: NodeType[]): string | null {
  const steps = workflow.nodes.flatMap((node) => {
    const type = types.find((candidate) => candidate.type === node.type);
    const provider = type?.providers.find((candidate) => candidate.id === node.params.provider);
    return provider && !provider.local ? [`${stepName(node, types)} (${provider.title})`] : [];
  });
  if (steps.length === 0) return null;
  return `In the cloud with your key: ${steps.join(', ')}. The rest runs on this Mac.`;
}
