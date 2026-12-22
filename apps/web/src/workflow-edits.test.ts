import { describe, expect, it } from 'bun:test';
import { defaultWorkflow, jobWorkflow, nodeTypes } from '../dev/mock-workflow.js';
import { addStep, deleteStep, moveStep, setParam } from './graph-edits.js';
import { change, cloudNote, edited, isChanged, NO_EDITS, redo, undo } from './workflow-edits.js';

const own = defaultWorkflow();
const cloud = setParam(own, 'voice', 'provider', 'elevenlabs');
const shorter = deleteStep(cloud, 'motion');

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
    const at = (x: number) => moveStep(own, 'voice', { x, y: 0 });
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

describe('cloudNote', () => {
  it('is empty while every step is local and names the steps that are not', () => {
    expect(cloudNote(own, nodeTypes)).toBeNull();
    expect(cloudNote(cloud, nodeTypes)).toBe(
      'In the cloud with your key: Voice (ElevenLabs). The rest runs on this Mac.',
    );
  });
});
