// Lays the graph out again: a column per distance from the start, rows that keep arrows short. Pure.

import type { Workflow } from './api.js';
import { COLUMN } from './graph-edits.js';
import { connections, nextSteps } from './workflow-graph.js';

const MIDDLE = 200;
const ROW = 240;
const LOWEST_ROW = 120;

/** `free` keeps a row empty for an arrow that passes the column on its way further. */
type Slot = { step: string; free: boolean };

export function tidyUp(workflow: Workflow): Workflow {
  const column = columns(workflow);
  const arrows = connections(workflow, null).filter(
    ({ source, target }) => (column.get(source) ?? 0) < (column.get(target) ?? 0),
  );
  const positions = new Map<string, { x: number; y: number }>();
  /** The last height of each step or of the arrow that leaves it. */
  const heights = new Map<string, number>();

  for (let index = 0; index <= Math.max(0, ...column.values()); index += 1) {
    const steps = workflow.nodes.filter((node) => column.get(node.id) === index);
    const slots: Slot[] = steps.map((node) => ({ step: node.id, free: false }));
    const passing = new Set(
      arrows
        .filter(({ source, target }) => before(column, source, index, target))
        .map(({ source }) => source)
        .filter(
          (source) => !arrows.some((a) => a.source === source && column.get(a.target) === index),
        ),
    );
    slots.push(...[...passing].map((step) => ({ step, free: true })));

    const pull = ({ step, free }: Slot): number => {
      const from = free ? [step] : arrows.filter((a) => a.target === step).map((a) => a.source);
      const known = from.map((source) => heights.get(source) ?? MIDDLE);
      return known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : MIDDLE;
    };
    const ordered = slots
      .map((slot) => ({ slot, pull: pull(slot) }))
      .sort((a, b) => a.pull - b.pull);
    const row = Math.max(LOWEST_ROW, Math.min(ROW, (2 * ROW) / Math.max(1, slots.length - 1)));
    ordered.forEach(({ slot }, place) => {
      const y = Math.round(MIDDLE + (place - (slots.length - 1) / 2) * row);
      heights.set(slot.step, y);
      if (!slot.free) positions.set(slot.step, { x: index * COLUMN, y });
    });
  }
  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => ({
      ...node,
      position: positions.get(node.id) ?? node.position,
    })),
  };
}

function before(column: Map<string, number>, source: string, index: number, target: string) {
  return (column.get(source) ?? 0) < index && index < (column.get(target) ?? 0);
}

/** The longest way from a step without inputs to each step. */
function columns(workflow: Workflow): Map<string, number> {
  const next = nextSteps(workflow);
  const column = new Map(workflow.nodes.map((node) => [node.id, 0]));
  // Without loops the longest way has fewer arrows than there are steps.
  for (let round = 1; round < workflow.nodes.length; round += 1) {
    for (const [source, targets] of next) {
      for (const target of targets) {
        column.set(target, Math.max(column.get(target) ?? 0, (column.get(source) ?? 0) + 1));
      }
    }
  }
  return column;
}
