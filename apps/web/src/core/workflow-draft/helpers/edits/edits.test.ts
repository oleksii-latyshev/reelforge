import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, jobWorkflow, nodeTypes } from '../../../../../dev/mock-workflow';
import { addNote } from '../notes';
import { addStep, deleteStep, moveStep, setParam } from '../steps';
import { change, edited, isChanged, NO_EDITS, redo, settle, undo } from '.';

const own = defaultWorkflow();
const cloud = setParam(own, 'voice', 'provider', 'elevenlabs');
const shorter = deleteStep(cloud, 'motion');
const noted = addNote(own).workflow;

describe('undo and redo', () => {
  const edits = change(change(NO_EDITS, cloud), shorter);

  it('take back and repeat every change in order', () => {
    expect(undo(edits).workflow).toBe(cloud);
    expect(undo(undo(edits)).workflow).toBeNull();
    expect(redo(undo(edits)).workflow).toBe(shorter);
    expect(redo(redo(undo(undo(edits)))).workflow).toBe(shorter);
  });

  it('do nothing at the ends, and a new change drops what was taken back', () => {
    expect(undo(NO_EDITS)).toBe(NO_EDITS);
    expect(redo(edits)).toBe(edits);
    expect(change(undo(edits), own).future).toEqual([]);
  });

  it('take a row of changes with one key as one, until something else happens', () => {
    function at(x: number) {
      return moveStep(own, 'voice', { x, y: 0 });
    }
    const moved = change(change(change(NO_EDITS, cloud), at(20), 'move'), at(40), 'move');
    expect(undo(moved).workflow).toBe(cloud);
    expect(change(undo(redo(undo(moved))), at(60), 'move').past).toHaveLength(2);
  });

  it('leave the topic alone', () => {
    expect(undo({ ...edits, topic: 'Moons' }).topic).toBe('Moons');
  });
});

describe('isChanged', () => {
  it('is true for another model, graph or topic than the job ran', () => {
    expect(isChanged(NO_EDITS, own, 'Tides')).toBe(false);
    expect(isChanged(change(NO_EDITS, cloud), own, null)).toBe(true);
    expect(isChanged(change(NO_EDITS, deleteStep(own, 'depth')), own, null)).toBe(true);
    expect(isChanged({ ...NO_EDITS, topic: 'Moons' }, own, 'Tides')).toBe(true);
    expect(isChanged({ ...NO_EDITS, topic: 'Tides ' }, own, 'Tides')).toBe(false);
  });

  it('is false for a moved step, a step put back and the topic of a new video', () => {
    const depth = nodeTypes.find(({ type }) => type === 'depth');
    if (!depth) throw new Error('no depth');
    const back = addStep(deleteStep(own, 'depth'), nodeTypes, depth, null).workflow;
    expect(isChanged(change(NO_EDITS, back), own, null)).toBe(false);
    const moved = moveStep(own, 'depth', { x: 0, y: 0 });
    expect(isChanged(change(NO_EDITS, moved), own, null)).toBe(false);
    expect(isChanged({ ...NO_EDITS, topic: 'Moons' }, own, null)).toBe(false);
  });
});

describe('edited', () => {
  it('puts the topic into the topic step of the changed workflow', () => {
    const result = edited(jobWorkflow('Tides'), { ...change(NO_EDITS, cloud), topic: ' Moons ' });
    expect(result.nodes[0]?.params).toEqual({ text: 'Moons' });
    expect(result.nodes.slice(1)).toEqual(cloud.nodes.slice(1));
    expect(edited(own, NO_EDITS)).toBe(own);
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

it('keeps a note out of what a run would do', () => {
  expect(isChanged(change(NO_EDITS, noted), own, null)).toBe(false);
});
