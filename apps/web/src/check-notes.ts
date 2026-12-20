// The API's check of a workflow in words. Pure.

import type { NodeType, Workflow, WorkflowCheck } from './api.js';
import { stepName } from './workflow-graph.js';

export type CheckNotes = {
  /** The peak against the limit, and what was not measured. */
  memory: string | null;
  overLimit: boolean;
  /** The steps that work for nothing. */
  unused: string | null;
};

export function checkNotes(
  check: WorkflowCheck,
  workflow: Workflow,
  types: NodeType[],
): CheckNotes {
  const name = (id: string): string => {
    const node = workflow.nodes.find((candidate) => candidate.id === id);
    return node ? stepName(node, types) : id;
  };
  // The check can be of the workflow before the last change.
  const present = (id: string): boolean => workflow.nodes.some((node) => node.id === id);
  const { peak, limit_gb: limit } = check;
  const unmeasured = check.unmeasured.filter(present);
  const unused = check.unused.filter(present);
  const overLimit = peak !== null && peak.gb > limit;
  const measured = peak && peakLine(peak.gb, limit, name(peak.node));
  const rest = unmeasured.length > 0 ? `Not measured: ${unmeasured.map(name).join(', ')}.` : null;
  return {
    memory: [measured, rest].filter((part) => part !== null).join(' ') || null,
    overLimit,
    unused:
      unused.length > 0
        ? `Nothing uses the result of ${list(unused.map(name))}, but a run still spends time on it.`
        : null,
  };
}

function peakLine(gb: number, limit: number, step: string): string {
  return gb > limit
    ? `Peak memory ${gb} GB at ${step}, above the ${limit} GB limit. This Mac may become very slow.`
    : `Peak memory ${gb} of ${limit} GB, at ${step}.`;
}

function list(names: string[]): string {
  const last = names.at(-1) ?? '';
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${last}` : last;
}
