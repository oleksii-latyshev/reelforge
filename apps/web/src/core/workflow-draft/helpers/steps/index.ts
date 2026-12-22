import type { Arrow, NodeType, Point, Workflow, WorkflowNode } from '../../types';
import { stepOf } from '../graph';
import { STEP_HEIGHT, STEP_WIDTH } from '../step-size';
import { connect, inputsOf, join, typeOf } from '../wiring';

export const COLUMN = 240;
const ROOM = 24;
const ROW = 120;

export function deleteStep(workflow: Workflow, id: string): Workflow {
  return {
    ...workflow,
    nodes: workflow.nodes.filter((node) => node.id !== id),
    edges: workflow.edges.filter((edge) => stepOf(edge.from) !== id && stepOf(edge.to) !== id),
  };
}

export function moveStep(workflow: Workflow, id: string, position: Point): Workflow {
  return changeNode(workflow, id, (node) => ({ ...node, position }));
}

export function setParam(
  workflow: Workflow,
  id: string,
  name: string,
  value: string | number,
): Workflow {
  function set(node: WorkflowNode) {
    return { ...node, params: { ...node.params, [name]: value } };
  }
  return changeNode(workflow, id, set);
}

function changeNode(
  workflow: Workflow,
  id: string,
  change: (node: WorkflowNode) => WorkflowNode,
): Workflow {
  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => (node.id === id ? change(node) : node)),
  };
}

export function library(
  workflow: Workflow,
  types: readonly NodeType[],
  arrow: Arrow | null,
): NodeType[] {
  const offered = types.filter(
    (type) => type.type !== 'topic' || !workflow.nodes.some((node) => node.type === 'topic'),
  );
  if (!arrow) return offered;
  const made = Object.values(typeOf(workflow, types, arrow.source)?.outputs ?? {});
  const taken = Object.values(typeOf(workflow, types, arrow.target)?.inputs ?? {});
  return offered.filter(
    (type) =>
      Object.values(type.inputs).some((kind) => made.includes(kind)) ||
      Object.values(type.outputs).some((kind) => taken.includes(kind)),
  );
}

export function addStep(
  workflow: Workflow,
  types: readonly NodeType[],
  type: NodeType,
  arrow: Arrow | null,
): { workflow: Workflow; id: string } {
  const id = freeId(workflow, type.type);
  const params = Object.fromEntries(
    Object.entries(type.params.properties ?? {}).map(([name, field]) => [name, field?.default]),
  );
  const node: WorkflowNode = { id, type: type.type, params, position: { x: 0, y: 0 } };
  let next: Workflow = { ...workflow, nodes: [...workflow.nodes, node] };

  const given = arrow && join(next, types, { source: id, target: arrow.target });
  if (given) next = connect(next, given);
  next = feedOthers(next, types, workflow.nodes, id);
  next = feedStep(next, types, id, arrow?.source);
  return { workflow: moveStep(next, id, freeSpot(next, id, arrow)), id };
}

function feedOthers(
  workflow: Workflow,
  types: readonly NodeType[],
  others: readonly WorkflowNode[],
  id: string,
): Workflow {
  let next = workflow;
  for (const { id: other } of others) {
    for (const input of inputsOf(next, types, other)) {
      const choice = input.choices.find(({ step }) => step === id);
      if (input.from === null && choice) next = connect(next, { from: choice.from, to: input.ref });
    }
  }
  return next;
}

function feedStep(
  workflow: Workflow,
  types: readonly NodeType[],
  id: string,
  source: string | undefined,
): Workflow {
  let next = workflow;
  for (const { ref } of inputsOf(next, types, id)) {
    const choices = inputsOf(next, types, id).find((input) => input.ref === ref)?.choices ?? [];
    const choice = choices.find(({ step }) => step === source) ?? choices[0];
    if (choice) next = connect(next, { from: choice.from, to: ref });
  }
  return next;
}

function freeId(workflow: Workflow, type: string): string {
  const taken = new Set(workflow.nodes.map((node) => node.id));
  if (!taken.has(type)) return type;
  let number = 2;
  while (taken.has(`${type}-${number}`)) number += 1;
  return `${type}-${number}`;
}

function freeSpot(workflow: Workflow, id: string, arrow: Arrow | null): Point {
  const others = workflow.nodes.filter((node) => node.id !== id);
  function at(step: string) {
    return others.find((node) => node.id === step)?.position;
  }
  const ends = arrow ? [at(arrow.source), at(arrow.target)] : [];
  const [start, end] = ends;
  const sources = workflow.edges
    .filter((edge) => stepOf(edge.to) === id)
    .flatMap((edge) => at(stepOf(edge.from)) ?? []);
  const last = sources.reduce<Point | null>((a, b) => (a && a.x >= b.x ? a : b), null);
  const spot = { x: 0, y: 200 };
  if (start && end) {
    spot.x = snap((start.x + end.x) / 2);
    spot.y = snap((start.y + end.y) / 2);
  } else if (last) {
    spot.x = last.x + COLUMN;
    spot.y = last.y;
  }
  function covered() {
    return others.some(
      ({ position }) =>
        Math.abs(position.x - spot.x) < STEP_WIDTH + ROOM &&
        Math.abs(position.y - spot.y) < STEP_HEIGHT.run + ROOM,
    );
  }
  while (covered()) spot.y += ROW;
  return spot;
}

function snap(value: number): number {
  return Math.round(value / 20) * 20;
}
