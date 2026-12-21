// Changes to the graph and the rules they keep: an arrow joins ports of the same type, an input
// takes one arrow, and no arrow closes a loop but a critic's arrow back to the script it reads.
// The API checks the same. Pure.

import type { NodeType, Workflow, WorkflowNode } from './api.js';
import { nextSteps, reaches, STEP_HEIGHT, STEP_WIDTH, stepName, stepOf } from './workflow-graph.js';

export const COLUMN = 240;
const ROOM = 24;
const ROW = 120;

export type Arrow = { source: string; target: string };
type Point = { x: number; y: number };
type Ports = { from: string; to: string };

function typeOf(workflow: Workflow, types: NodeType[], id: string): NodeType | undefined {
  const node = workflow.nodes.find((candidate) => candidate.id === id);
  return types.find((type) => type.type === node?.type);
}

/** What an arrow from one step to another would join, or null when it cannot be drawn. */
export function join(workflow: Workflow, types: NodeType[], arrow: Arrow): Ports | null {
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

/** Draws an arrow; the input lets go of the one it had. */
export function connect(workflow: Workflow, { from, to }: Ports): Workflow {
  const others = disconnect(workflow, to).edges;
  return { ...workflow, edges: [...others, { from, to, max_rounds: null }] };
}

/** Frees one input, `node.port`. */
export function disconnect(workflow: Workflow, to: string): Workflow {
  const edges = workflow.edges.filter((edge) => edge.to !== to || edge.max_rounds !== null);
  return keepLoops({ ...workflow, edges });
}

/** Removes everything that joins one step to another: the canvas draws it as one arrow. */
export function deleteArrow(workflow: Workflow, { source, target }: Arrow): Workflow {
  const edges = workflow.edges.filter(
    (edge) => stepOf(edge.from) !== source || stepOf(edge.to) !== target,
  );
  return keepLoops({ ...workflow, edges });
}

/** The step a critic reads its script from, if its notes can go back there; else null. */
export function writerOf(workflow: Workflow, types: NodeType[], critic: string): string | null {
  const from = workflow.edges.find((edge) => edge.to === `${critic}.script`)?.from;
  const writer = from ? stepOf(from) : null;
  if (writer === null || !('notes' in (typeOf(workflow, types, writer)?.loop_inputs ?? {}))) {
    return null;
  }
  return writer;
}

/** Sends a critic's notes back to its writer for up to `rounds` rounds, or stops it with null. */
export function setLoop(
  workflow: Workflow,
  types: NodeType[],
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

/** Drops an arrow back whose critic no longer reads the script it goes back to. */
function keepLoops(workflow: Workflow): Workflow {
  const reads = new Set(workflow.edges.map((edge) => `${stepOf(edge.from)}>${edge.to}`));
  const edges = workflow.edges.filter(
    (edge) =>
      edge.max_rounds === null || reads.has(`${stepOf(edge.to)}>${stepOf(edge.from)}.script`),
  );
  return { ...workflow, edges };
}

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
  const set = (node: WorkflowNode) => ({ ...node, params: { ...node.params, [name]: value } });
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

export type Input = {
  /** As edges write it: `node.port`. */
  ref: string;
  kind: string;
  /** The output it is joined to, or null. */
  from: string | null;
  /** The outputs it could be joined to without a loop. */
  choices: { from: string; step: string }[];
};

/** A step's inputs, what each one gets and what it could get. */
export function inputsOf(workflow: Workflow, types: NodeType[], id: string): Input[] {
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

/** The titles of the steps that make a port type: "Voice". */
export function makers(types: NodeType[], kind: string): string {
  const titles = types
    .filter((type) => Object.values(type.outputs).includes(kind))
    .map((type) => type.title);
  return titles.join(' or ') || kind;
}

/** Steps with an input nothing is joined to → what they need: "Needs Keyframes and Voice". */
export function missing(workflow: Workflow, types: NodeType[]): Map<string, string> {
  const needs = workflow.nodes.flatMap((node): [string, string][] => {
    const free = inputsOf(workflow, types, node.id).filter((input) => input.from === null);
    const names = free.map((input) => makers(types, input.kind));
    const last = names.pop();
    if (last === undefined) return [];
    return [[node.id, `Needs ${names.length > 0 ? `${names.join(', ')} and ${last}` : last}`]];
  });
  return new Map(needs);
}

/** Why the workflow cannot run, in one line, or null when every input is connected. */
export function problemLine(workflow: Workflow, types: NodeType[]): string | null {
  if (workflow.nodes.length === 0) return 'The workflow has no steps. Add one.';
  const needs = missing(workflow, types);
  const first = workflow.nodes.find((node) => needs.has(node.id));
  if (!first) return null;
  const line = `${stepName(first, types)} ${needs.get(first.id)?.replace('Needs', 'needs')}.`;
  return needs.size > 1 ? `${line} ${needs.size - 1} more to connect.` : line;
}

/** The steps that can be added; on an arrow, those that can join one of its ends. */
export function library(workflow: Workflow, types: NodeType[], arrow: Arrow | null): NodeType[] {
  // A job has one topic, so a second Topic step would say the same.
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

/**
 * Adds a step with its default params and joins what can be joined: on an arrow, the step takes
 * the arrow's target over; elsewhere it feeds the inputs that wait for its output. Its own inputs
 * prefer the arrow's source.
 */
export function addStep(
  workflow: Workflow,
  types: NodeType[],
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
  for (const { id: other } of workflow.nodes) {
    for (const input of inputsOf(next, types, other)) {
      const choice = input.choices.find(({ step }) => step === id);
      if (input.from === null && choice) next = connect(next, { from: choice.from, to: input.ref });
    }
  }
  for (const { ref } of inputsOf(next, types, id)) {
    const choices = inputsOf(next, types, id).find((input) => input.ref === ref)?.choices ?? [];
    const choice = choices.find(({ step }) => step === arrow?.source) ?? choices[0];
    if (choice) next = connect(next, { from: choice.from, to: ref });
  }
  return { workflow: moveStep(next, id, freeSpot(next, id, arrow)), id };
}

function freeId(workflow: Workflow, type: string): string {
  const taken = new Set(workflow.nodes.map((node) => node.id));
  if (!taken.has(type)) return type;
  let number = 2;
  while (taken.has(`${type}-${number}`)) number += 1;
  return `${type}-${number}`;
}

/** Between the arrow's ends, or a column after the last step it gets something from. */
function freeSpot(workflow: Workflow, id: string, arrow: Arrow | null): Point {
  const others = workflow.nodes.filter((node) => node.id !== id);
  const at = (step: string) => others.find((node) => node.id === step)?.position;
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
  const covered = () =>
    others.some(
      ({ position }) =>
        Math.abs(position.x - spot.x) < STEP_WIDTH + ROOM &&
        Math.abs(position.y - spot.y) < STEP_HEIGHT.run + ROOM,
    );
  while (covered()) spot.y += ROW;
  return spot;
}

function snap(value: number): number {
  return Math.round(value / 20) * 20;
}
