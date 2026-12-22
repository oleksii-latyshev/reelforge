import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, jobWorkflow } from '../dev/mock-workflow.js';
import { moveStep, setParam } from './graph-edits.js';
import {
  addNote,
  canvasId,
  deleteNote,
  findNote,
  moveOnCanvas,
  placeOf,
  writeNote,
} from './note-edits.js';
import { fileName, portable, sameFile, toFile } from './share.js';
import { tidyUp } from './tidy-up.js';
import { change, isChanged, NO_EDITS, settle, undo } from './workflow-edits.js';

const own = defaultWorkflow();
const noted = addNote(own).workflow;

describe('a file', () => {
  it('has the settings and notes but not the topic', () => {
    const asked = setParam(
      jobWorkflow('My secret topic', noted),
      'script',
      'instructions',
      'Rhyme',
    );
    const file = toFile(writeNote(asked, 'note-1', 'Slow'));
    expect(file).toContain('Rhyme');
    expect(file).toContain('Slow');
    expect(file).not.toContain('My secret topic');
    expect(Object.keys(JSON.parse(file))).toEqual(['version', 'name', 'nodes', 'edges', 'notes']);
  });

  it('is named after the workflow without characters a file system refuses', () => {
    expect(fileName({ ...own, name: '../Night: reel!' })).toBe('night-reel.workflow.json');
    expect(fileName({ ...own, name: 'Ніч' })).toBe('ніч.workflow.json');
    expect(fileName({ ...own, name: '…' })).toBe('reelforge.workflow.json');
  });
});

describe('sameFile', () => {
  it('ignores the topic and the order the API writes settings in', () => {
    const nodes = own.nodes.map((node) => ({
      ...node,
      params: Object.fromEntries(Object.entries(node.params).reverse()),
    }));
    expect(sameFile({ ...jobWorkflow('Tides'), nodes }, portable(own))).toBe(true);
  });

  it('sees a name, a place, a setting and a note', () => {
    const changed = [
      { ...own, name: 'Other' },
      moveStep(own, 'voice', { x: 1, y: 1 }),
      setParam(own, 'script', 'instructions', 'Rhyme'),
      noted,
    ];
    expect(changed.map((other) => sameFile(own, other))).toEqual([false, false, false, false]);
  });
});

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

  it('change neither a run nor Tidy up', () => {
    expect(isChanged(change(NO_EDITS, noted), own, null)).toBe(false);
    expect(tidyUp(noted).notes).toEqual(noted.notes);
  });
});

describe('settle', () => {
  it('keeps Undo working under a new name when the workflow below is replaced', () => {
    const edits = settle(change(change(NO_EDITS, noted), null), own, 'Mine');
    expect(edits.workflow).toEqual({ ...own, name: 'Mine' });
    expect(undo(edits).workflow).toEqual({ ...noted, name: 'Mine' });
    expect(undo(undo(edits)).workflow).toEqual({ ...own, name: 'Mine' });
  });
});
