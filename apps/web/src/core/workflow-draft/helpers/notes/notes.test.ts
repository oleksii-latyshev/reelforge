import { describe, expect, it } from 'bun:test';
import { defaultWorkflow } from '../../../../../dev/mock-workflow';
import { tidyUp } from '../tidy-up';
import { addNote, canvasId, deleteNote, findNote, moveOnCanvas, placeOf } from '.';

const own = defaultWorkflow();
const noted = addNote(own).workflow;

describe('notes', () => {
  it('are added under the graph with their own ids', () => {
    const { workflow, note } = addNote(noted);
    const [first] = noted.notes;
    expect(note.id).toBe('note-2');
    expect(note.position.y).toBeGreaterThan(first?.position.y ?? 0);
    expect(Math.min(...workflow.notes.map(({ position }) => position.y))).toBeGreaterThan(
      Math.max(...own.nodes.map(({ position }) => position.y)),
    );
    expect(addNote({ ...own, nodes: [] }).note.position).toEqual({ x: 0, y: 200 });
  });

  it('move and go without touching a step, even one with the same id', () => {
    const clash = { ...own, notes: [{ id: 'voice', text: '', position: { x: 0, y: 0 } }] };
    const id = canvasId({ id: 'voice', text: '', position: { x: 0, y: 0 } });
    const moved = moveOnCanvas(clash, id, { x: 40, y: 40 });
    expect(moved.nodes).toEqual(own.nodes);
    expect(placeOf(moved, id)).toEqual({ x: 40, y: 40 });
    expect(findNote(moved, 'voice')).toBeUndefined();
    expect(deleteNote(moved, 'voice')).toEqual(own);
  });

  it('do not move in Tidy up', () => {
    expect(tidyUp(noted).notes).toEqual(noted.notes);
  });
});
