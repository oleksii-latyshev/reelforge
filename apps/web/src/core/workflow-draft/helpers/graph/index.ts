import type { NodeType, Workflow, WorkflowEdge, WorkflowNode } from '../../types';

export type Connection = {
  id: string;
  source: string;
  target: string;
  rounds: number | null;
};

export function stepName(node: WorkflowNode, types: readonly NodeType[]): string {
  const title = types.find((type) => type.type === node.type)?.title ?? node.type;
  const number = node.id.startsWith(`${node.type}-`) ? node.id.slice(node.type.length + 1) : '';
  return /^\d+$/.test(number) ? `${title} ${number}` : title;
}

export function connections(workflow: Workflow, selected: string | null): Connection[] {
  const pairs = new Map<string, Connection>();
  for (const edge of workflow.edges) {
    const { source, target } = ends(edge);
    const id = `${source}-${target}`;
    pairs.set(id, { id, source, target, rounds: edge.max_rounds });
  }
  const all = [...pairs.values()];
  const next = nextSteps(workflow);
  return all.filter(
    ({ source, target, rounds }) =>
      rounds !== null ||
      source === selected ||
      target === selected ||
      !(next.get(source) ?? []).some((step) => step !== target && reaches(next, step, target)),
  );
}

export function makesVideo(workflow: Workflow, types: readonly NodeType[]): boolean {
  return workflow.nodes.some((node) => {
    const type = types.find((candidate) => candidate.type === node.type);
    return Object.values(type?.outputs ?? {}).includes('Video');
  });
}

export function stepOf(port: string): string {
  return port.split('.')[0] ?? port;
}

function ends(edge: WorkflowEdge): { source: string; target: string } {
  return { source: stepOf(edge.from), target: stepOf(edge.to) };
}

export function nextSteps(workflow: Workflow): Map<string, string[]> {
  const next = new Map<string, string[]>();
  for (const edge of workflow.edges) {
    if (edge.max_rounds !== null) continue;
    const { source, target } = ends(edge);
    next.set(source, [...(next.get(source) ?? []), target]);
  }
  return next;
}

export function reaches(next: Map<string, string[]>, start: string, goal: string): boolean {
  const seen = new Set<string>();
  const stack = [start];
  for (let step = stack.pop(); step !== undefined; step = stack.pop()) {
    if (step === goal) return true;
    if (seen.has(step)) continue;
    seen.add(step);
    stack.push(...(next.get(step) ?? []));
  }
  return false;
}
