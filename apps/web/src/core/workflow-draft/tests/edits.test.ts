import { describe, expect, it } from 'bun:test';
import { openJobAtom } from '@/core/current-job';
import { moveStep, setParam } from '../helpers/steps';
import { saveAtom } from '../model/canvas';
import { checkAtom, problemAtom } from '../model/check';
import {
  canRedoAtom,
  changedAtom,
  changeWorkflowAtom,
  dirtyAtom,
  discardAtom,
  keptAsBuiltInAtom,
  loadedAtom,
  redoAtom,
  setTopicAtom,
  topicAtom,
  touchedAtom,
  undoAtom,
} from '../model/draft';
import type { Workflow } from '../types';
import { makeDraft, NO_PROBLEMS, ok, settle } from './fakes';

type Draft = ReturnType<typeof makeDraft>;

async function loaded(draft: Draft = makeDraft()) {
  await settle();
  return draft;
}

function canvas({ registry }: Draft): Workflow {
  const current = registry.get(loadedAtom);
  if (!current) throw new Error('nothing on the canvas');
  return current.workflow;
}

function instructions(draft: Draft) {
  return canvas(draft).nodes.find(({ id }) => id === 'script')?.params.instructions;
}

function instruct(draft: Draft, text: string, key?: string) {
  const workflow = setParam(canvas(draft), 'script', 'instructions', text);
  draft.registry.set(changeWorkflowAtom, { workflow, key });
}

describe('the edits of the canvas', () => {
  it('start clean, on the built-in workflow', async () => {
    const draft = await loaded();
    expect(draft.registry.get(dirtyAtom)).toBe(false);
    expect(draft.registry.get(changedAtom)).toBe(false);
    expect(draft.registry.get(touchedAtom)).toBe(false);
    expect(draft.registry.get(keptAsBuiltInAtom)).toBe(true);
  });

  it('take a moved step as edited and dirty, but not changed or checked again', async () => {
    const draft = await loaded();
    const checks = draft.sent('POST', '/api/workflows/check').length;
    draft.registry.set(changeWorkflowAtom, {
      workflow: moveStep(canvas(draft), 'voice', { x: 0, y: 0 }),
    });
    await settle();
    expect(draft.registry.get(touchedAtom)).toBe(true);
    expect(draft.registry.get(dirtyAtom)).toBe(true);
    expect(draft.registry.get(changedAtom)).toBe(false);
    expect(draft.sent('POST', '/api/workflows/check')).toHaveLength(checks);
  });

  it('put the topic of the job into its step, and count another topic as a change', async () => {
    const draft = makeDraft();
    draft.registry.mount(openJobAtom);
    draft.registry.set(openJobAtom, 'abc');
    await settle();
    expect(draft.registry.get(topicAtom)).toBe('Tides');
    draft.registry.set(setTopicAtom, ' Moons ');
    expect(draft.registry.get(changedAtom)).toBe(true);
    expect(canvas(draft).nodes[0]?.params.text).toBe('Moons');
  });

  it('take a row of changes with one key as one step of Undo', async () => {
    const draft = await loaded();
    instruct(draft, 'S', 'instructions script');
    instruct(draft, 'Sh', 'instructions script');
    instruct(draft, 'Short');
    draft.registry.set(undoAtom, null);
    expect(instructions(draft)).toBe('Sh');
    draft.registry.set(undoAtom, null);
    expect(instructions(draft)).toBe('');
    expect(draft.registry.get(canRedoAtom)).toBe(true);
    draft.registry.set(redoAtom, null);
    expect(instructions(draft)).toBe('Sh');
  });

  it('discard the changes and keep the topic of a new video', async () => {
    const draft = await loaded();
    draft.registry.set(setTopicAtom, 'Moons');
    instruct(draft, 'Short');
    draft.registry.set(discardAtom, null);
    expect(instructions(draft)).toBe('');
    expect(draft.registry.get(topicAtom)).toBe('Moons');
  });

  it('keep Undo and Redo under the saved name after Save', async () => {
    const draft = await loaded();
    instruct(draft, 'Short');
    draft.registry.set(saveAtom, { place: 'name', name: 'Night' });
    await settle();
    expect(draft.registry.get(dirtyAtom)).toBe(false);
    draft.registry.set(undoAtom, null);
    expect(canvas(draft).name).toBe('Night');
    expect(instructions(draft)).toBe('');
    expect(draft.registry.get(dirtyAtom)).toBe(true);
    draft.registry.set(redoAtom, null);
    expect(draft.registry.get(dirtyAtom)).toBe(false);
  });
});

describe('the check of the canvas', () => {
  function problem(message: string) {
    return {
      ...NO_PROBLEMS,
      problems: [{ message, node: null, port: null }],
    };
  }
  function isCheck({ path }: { path: string }) {
    return path === '/api/workflows/check';
  }

  it('keeps the previous answer while it checks a change', async () => {
    const draft = await loaded();
    const release = draft.hold(isCheck);
    instruct(draft, 'Short');
    await settle();
    expect(draft.registry.get(checkAtom)).toEqual(NO_PROBLEMS);
    expect(draft.registry.get(problemAtom)).toBeNull();
    release(ok(problem('Late.')));
    await settle();
    expect(draft.registry.get(problemAtom)).toBe('Late.');
  });

  it('stops blocking a run on a problem the change may have fixed', async () => {
    const draft = await loaded(
      makeDraft((request) => (isCheck(request) ? ok(problem('Too long.')) : undefined)),
    );
    expect(draft.registry.get(problemAtom)).toBe('Too long.');
    const release = draft.hold(isCheck);
    instruct(draft, 'Short');
    await settle();
    expect(draft.registry.get(problemAtom)).toBeNull();
    release(ok(NO_PROBLEMS));
    await settle();
    expect(draft.registry.get(problemAtom)).toBeNull();
  });

  it('never lets a late answer to an older check replace a newer one', async () => {
    const draft = await loaded();
    const older = draft.hold(isCheck);
    instruct(draft, 'First');
    await settle();
    const newer = draft.hold(isCheck);
    instruct(draft, 'Second');
    await settle();
    newer(ok(problem('Newer.')));
    await settle();
    older(ok(problem('Older.')));
    await settle();
    expect(draft.registry.get(problemAtom)).toBe('Newer.');
  });
});
