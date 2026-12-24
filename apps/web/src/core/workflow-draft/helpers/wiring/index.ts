import type { Arrow, NodeType, Ports, Workflow } from '../../types';
import { nextSteps, reaches, stepOf } from '../graph';

export function typeOf(
  workflow: Workflow,
  types: readonly NodeType[],
  id: string,
): NodeType | undefined {
  const node = workflow.nodes.find((candidate) => candidate.id === id);
  return types.find((type) => type.type === node?.type);
}

export function join(workflow: Workflow, types: readonly NodeType[], arrow: Arrow): Ports | null {
  if (reaches(nextSteps(workflow), arrow.target, arrow.source)) return null;
  const outputs = Object.entries(typeOf(workflow, types, arrow.source)?.outputs ?? {});
  const inputs = Object.entries(typeOf(workflow, types, arrow.target)?.inputs ?? {});
  const pairs = outputs.flatMap(([output, made]) =>
    inputs
      .filter(([, taken]) => taken === made)
      .map(([input]) => ({ from: `${arrow.source}.${output}`, to: `${arrow.target}.${input}` })),
  );
  const into = new Map(workflow.edges.map((edge) => [edge.to, edge.from]));
  return (
    pairs.find(({ to }) => !into.has(to)) ??
    pairs.find(({ from, to }) => into.get(to) !== from) ??
    null
  );
}

export function connect(workflow: Workflow, { from, to }: Ports): Workflow {
  const others = disconnect(workflow, to).edges;
  return { ...workflow, edges: [...others, { from, to, max_rounds: null }] };
}

export function disconnect(workflow: Workflow, to: string): Workflow {
  const edges = workflow.edges.filter((edge) => edge.to !== to || edge.max_rounds !== null);
  return keepLoops({ ...workflow, edges });
}

export function deleteArrow(workflow: Workflow, { source, target }: Arrow): Workflow {
  const edges = workflow.edges.filter(
    (edge) => stepOf(edge.from) !== source || stepOf(edge.to) !== target,
  );
  return keepLoops({ ...workflow, edges });
}

export function writerOf(
  workflow: Workflow,
  types: readonly NodeType[],
  critic: string,
): string | null {
  const notes = typeOf(workflow, types, critic)?.outputs.notes;
  if (notes === undefined) return null;
  const read = workflow.edges
    .filter((edge) => edge.max_rounds === null && stepOf(edge.to) === critic)
    .map((edge) => stepOf(edge.from));
  return read.find((id) => typeOf(workflow, types, id)?.loop_inputs.notes === notes) ?? null;
}

export function setLoop(
  workflow: Workflow,
  types: readonly NodeType[],
  critic: string,
  rounds: number | null,
): Workflow {
  const others = workflow.edges.filter(
    (edge) => edge.max_rounds === null || stepOf(edge.from) !== critic,
  );
  const writer = writerOf(workflow, types, critic);
  if (rounds === null || writer === null) return { ...workflow, edges: others };
  const back = { from: `${critic}.notes`, to: `${writer}.notes`, max_rounds: rounds };
  return { ...workflow, edges: [...others, back] };
}

function keepLoops(workflow: Workflow): Workflow {
  const arrows = workflow.edges.filter((edge) => edge.max_rounds === null);
  const reads = new Set(arrows.map((edge) => `${stepOf(edge.from)}>${stepOf(edge.to)}`));
  const edges = workflow.edges.filter(
    (edge) => edge.max_rounds === null || reads.has(`${stepOf(edge.to)}>${stepOf(edge.from)}`),
  );
  return { ...workflow, edges };
}

export type Input = {
  ref: string;
  kind: string;
  from: string | null;
  choices: { from: string; step: string }[];
};

export function inputsOf(workflow: Workflow, types: readonly NodeType[], id: string): Input[] {
  const next = nextSteps(workflow);
  return Object.entries(typeOf(workflow, types, id)?.inputs ?? {}).map(([port, kind]) => {
    const ref = `${id}.${port}`;
    const from = workflow.edges.find((edge) => edge.to === ref && edge.max_rounds === null)?.from;
    const choices = workflow.nodes
      .filter((node) => !reaches(next, id, node.id))
      .flatMap((node) =>
        Object.entries(typeOf(workflow, types, node.id)?.outputs ?? {})
          .filter(([, made]) => made === kind)
          .map(([output]) => ({ from: `${node.id}.${output}`, step: node.id })),
      );
    return { ref, kind, from: from ?? null, choices };
  });
}
