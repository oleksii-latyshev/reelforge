import type { Note, Point, Workflow } from '../../types';
import { STEP_HEIGHT } from '../step-size';
import { moveStep } from '../steps';

export const NOTE_SIZE = { width: 200, height: 120 };
export const NOTE_MAX_LENGTH = 1000;
const MARK = 'note:';
const ROOM = 40;

export function canvasId(note: Note): string {
  return `${MARK}${note.id}`;
}

export function findNote(workflow: Workflow, onCanvas: string | null): Note | undefined {
  return workflow.notes.find((note) => canvasId(note) === onCanvas);
}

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

export function placeOf(workflow: Workflow, id: string): Point | undefined {
  const item = findNote(workflow, id) ?? workflow.nodes.find((step) => step.id === id);
  return item?.position;
}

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
