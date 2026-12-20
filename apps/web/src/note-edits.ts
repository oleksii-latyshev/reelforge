// Notes on the canvas: yellow text that belongs to the workflow but not to a run. Pure.

import type { Note, Workflow } from './api.js';
import { moveStep } from './graph-edits.js';
import { STEP_HEIGHT } from './workflow-graph.js';

export const NOTE_SIZE = { width: 200, height: 120 };
export const NOTE_MAX_LENGTH = 1000;
const MARK = 'note:';
const ROOM = 40;

type Point = { x: number; y: number };

/** The id of a note on the canvas, where it stands among steps that may have the same one. */
export function canvasId(note: Note): string {
  return `${MARK}${note.id}`;
}

export function findNote(workflow: Workflow, onCanvas: string | null): Note | undefined {
  return workflow.notes.find((note) => canvasId(note) === onCanvas);
}

/** Adds an empty note under the graph and the other notes. */
export function addNote(workflow: Workflow): { workflow: Workflow; note: Note } {
  const taken = new Set(workflow.notes.map(({ id }) => id));
  let number = 1;
  while (taken.has(`note-${number}`)) number += 1;
  const bottoms = [
    ...workflow.nodes.map(({ position }) => position.y + STEP_HEIGHT.run),
    ...workflow.notes.map(({ position }) => position.y + NOTE_SIZE.height),
  ];
  const lefts = [...workflow.nodes, ...workflow.notes].map(({ position }) => position.x);
  const position =
    lefts.length > 0
      ? { x: Math.min(...lefts), y: Math.ceil((Math.max(...bottoms) + ROOM) / 20) * 20 }
      : { x: 0, y: 200 };
  const note = { id: `note-${number}`, text: '', position };
  return { workflow: { ...workflow, notes: [...workflow.notes, note] }, note };
}

export function writeNote(workflow: Workflow, id: string, text: string): Workflow {
  return changeNote(workflow, id, (note) => ({ ...note, text }));
}

export function deleteNote(workflow: Workflow, id: string): Workflow {
  return { ...workflow, notes: workflow.notes.filter((note) => note.id !== id) };
}

/** Where a step or a note stands, by its id on the canvas. */
export function placeOf(workflow: Workflow, id: string): Point | undefined {
  const item = findNote(workflow, id) ?? workflow.nodes.find((step) => step.id === id);
  return item?.position;
}

/** Moves a step or a note, by its id on the canvas. */
export function moveOnCanvas(workflow: Workflow, id: string, position: Point): Workflow {
  const note = findNote(workflow, id);
  if (!note) return moveStep(workflow, id, position);
  return changeNote(workflow, note.id, (found) => ({ ...found, position }));
}

function changeNote(workflow: Workflow, id: string, change: (note: Note) => Note): Workflow {
  return {
    ...workflow,
    notes: workflow.notes.map((note) => (note.id === id ? change(note) : note)),
  };
}
