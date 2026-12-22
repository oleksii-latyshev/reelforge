import { describe, expect, it } from 'bun:test';
import { draftErrorMessage } from '../helpers/error-message';
import { setParam } from '../helpers/steps';
import { actionAtom, resetActionAtom } from '../model/action';
import {
  openBuiltInAtom,
  openSavedAtom,
  openTemplateAtom,
  proceedAtom,
  saveAtom,
  startNewVideoAtom,
  stayAtom,
} from '../model/canvas';
import { changeWorkflowAtom, dirtyAtom, loadedAtom, setTopicAtom, topicAtom } from '../model/draft';
import { leavingAtom, savedAtom } from '../model/state';
import { aSaved, makeDraft, ok, refused, settle, workflowNamed } from './fakes';

type Draft = ReturnType<typeof makeDraft>;

async function dirtyDraft(draft: Draft = makeDraft()) {
  await settle();
  const current = draft.registry.get(loadedAtom);
  if (!current) throw new Error('nothing on the canvas');
  draft.registry.set(changeWorkflowAtom, {
    workflow: setParam(current.workflow, 'script', 'instructions', 'Short.'),
  });
  return draft;
}

function shownName({ registry }: Draft) {
  return registry.get(loadedAtom)?.workflow.name;
}

const CALLERS: [string, (draft: Draft) => void, string][] = [
  [
    'New video',
    ({ registry }) => registry.set(startNewVideoAtom, { onLeft: () => {} }),
    'Explainer reel',
  ],
  ['the built-in one', ({ registry }) => registry.set(openBuiltInAtom, null), 'Explainer reel'],
  [
    'a template',
    ({ registry }) =>
      registry.set(openTemplateAtom, { id: 't', workflow: workflowNamed('Template') }),
    'Template',
  ],
  [
    'a saved workflow',
    ({ registry }) => registry.set(openSavedAtom, { savedId: 'Night' }),
    'Night',
  ],
];

function instructions({ registry }: Draft) {
  const workflow = registry.get(loadedAtom)?.workflow;
  return workflow?.nodes.find(({ id }) => id === 'script')?.params.instructions;
}

describe.each(CALLERS)('leaving unsaved changes for %s', (_, leave, name) => {
  it('asks first, and Cancel stays', async () => {
    const draft = await dirtyDraft();
    leave(draft);
    await settle();
    expect(draft.registry.get(leavingAtom)).not.toBeNull();
    draft.registry.set(stayAtom, null);
    expect(draft.registry.get(leavingAtom)).toBeNull();
    expect(draft.registry.get(dirtyAtom)).toBe(true);
  });

  it('goes on without saving', async () => {
    const draft = await dirtyDraft();
    leave(draft);
    await settle();
    draft.registry.set(proceedAtom, null);
    await settle();
    expect(draft.sent('POST', '/api/workflows')).toHaveLength(0);
    expect(shownName(draft)).toBe(name);
    expect(instructions(draft)).toBe('');
  });

  it('saves, then goes on', async () => {
    const draft = await dirtyDraft();
    leave(draft);
    await settle();
    draft.registry.set(saveAtom, {
      place: 'leave',
      onDone: () => draft.registry.set(proceedAtom, null),
    });
    await settle();
    expect(draft.sent('POST', '/api/workflows')).toHaveLength(1);
    expect(draft.registry.get(leavingAtom)).toBeNull();
  });
});

describe('the gate', () => {
  it('goes on at once when nothing would be lost, and keeps the topic', async () => {
    const draft = makeDraft();
    await settle();
    draft.registry.set(setTopicAtom, 'Moons');
    draft.registry.set(openTemplateAtom, { id: 't', workflow: workflowNamed('Template') });
    expect(draft.registry.get(leavingAtom)).toBeNull();
    expect(shownName(draft)).toBe('Template');
    expect(draft.registry.get(topicAtom)).toBe('Moons');
  });

  it('switches the screen and drops the topic only once New video goes on', async () => {
    const draft = await dirtyDraft();
    draft.registry.set(setTopicAtom, 'Moons');
    let lefts = 0;
    draft.registry.set(startNewVideoAtom, {
      onLeft: () => {
        lefts += 1;
      },
    });
    expect(lefts).toBe(0);
    draft.registry.set(proceedAtom, null);
    expect(lefts).toBe(1);
    expect(draft.registry.get(topicAtom)).toBe('');
  });

  it('keeps the edits and stays open when saving fails', async () => {
    const draft = await dirtyDraft(
      makeDraft(({ method }) =>
        method === 'POST' ? refused(409, 'workflow_name_taken', 'Taken.') : undefined,
      ),
    );
    draft.registry.set(openBuiltInAtom, null);
    draft.registry.set(saveAtom, {
      place: 'leave',
      onDone: () => draft.registry.set(proceedAtom, null),
    });
    await settle();
    const { failure, busy } = draft.registry.get(actionAtom('leave'));
    expect(failure && draftErrorMessage(failure)).toBe('Taken.');
    expect(busy).toBe(false);
    expect(draft.registry.get(leavingAtom)).not.toBeNull();
    expect(draft.registry.get(dirtyAtom)).toBe(true);
  });

  it('ends on the workflow asked for last, however late the first one answers', async () => {
    const draft = makeDraft();
    await settle();
    const release = draft.hold(({ path }) => path === '/api/workflows/a');
    draft.registry.set(openSavedAtom, { savedId: 'a' });
    await settle();
    draft.registry.set(resetActionAtom, 'dialog');
    draft.registry.set(openSavedAtom, { savedId: 'b' });
    await settle();
    release(ok(aSaved('a', 'A')));
    await settle();
    expect(draft.registry.get(savedAtom)?.id).toBe('b');
    expect(shownName(draft)).toBe('b');
  });
});

describe('a second command', () => {
  it('neither sends another request nor aborts the first', async () => {
    const draft = await dirtyDraft();
    const release = draft.hold(({ method }) => method === 'POST');
    draft.registry.set(saveAtom, { place: 'dialog', name: 'Night', done: 'Saved.' });
    draft.registry.set(saveAtom, { place: 'dialog', name: 'Night', done: 'Saved.' });
    await settle();
    release(ok(aSaved('n', 'Night')));
    await settle();
    expect(draft.sent('POST', '/api/workflows')).toHaveLength(1);
    expect(draft.registry.get(savedAtom)?.id).toBe('n');
    expect(draft.registry.get(actionAtom('dialog'))).toMatchObject({ busy: false, said: 'Saved.' });
  });
});

describe('a save that answers late', () => {
  it('does not claim the workflow opened in the meantime', async () => {
    const draft = await dirtyDraft();
    const release = draft.hold(({ method }) => method === 'POST');
    draft.registry.set(saveAtom, { place: 'name' });
    await settle();
    draft.registry.set(openTemplateAtom, { id: 't', workflow: workflowNamed('Template') });
    draft.registry.set(proceedAtom, null);
    release(ok(aSaved('n', 'Night')));
    await settle();
    expect(draft.registry.get(savedAtom)).toBeNull();
    expect(shownName(draft)).toBe('Template');
  });
});
