import { describe, expect, it } from 'bun:test';
import { newVideoAtom, openJobAtom } from '@/core/current-job';
import { draftErrorMessage } from '../helpers/error-message';
import { builtInAtom, loadedAtom, savedIdAtom } from '../model/draft';
import { sourceErrorAtom } from '../model/source';
import { addressedAtom, savedAtom } from '../model/state';
import { makeDraft, ok, refused, settle, workflowNamed } from './fakes';

type Draft = ReturnType<typeof makeDraft>;

function shownName({ registry }: Draft) {
  return registry.get(loadedAtom)?.workflow.name ?? null;
}

function errorText({ registry }: Draft) {
  const failure = registry.get(sourceErrorAtom);
  return failure && draftErrorMessage(failure);
}

function isJobWorkflow({ path }: { path: string }) {
  return path === '/api/jobs/abc/workflow';
}

describe('loading the canvas', () => {
  it('shows the built-in workflow of a new video, the first template', async () => {
    const draft = makeDraft();
    await settle();
    expect(shownName(draft)).toBe('Explainer reel');
    expect(draft.registry.get(builtInAtom)?.name).toBe('Explainer reel');
  });

  it('shows the workflow of the job, asked for by its encoded id', async () => {
    const draft = makeDraft(({ path }) =>
      path === '/api/jobs/a%20b' ? ok({ ...jobAnswer, id: 'a b' }) : undefined,
    );
    draft.registry.mount(openJobAtom);
    draft.registry.set(openJobAtom, 'a b');
    await settle();
    expect(draft.sent('GET', '/api/jobs/a%20b/workflow')).toHaveLength(1);
    expect(shownName(draft)).toBe('Of the job');
  });

  it('shows the workflow the address names, and keeps its id while it loads', async () => {
    const draft = makeDraft(undefined, { addressed: 'Night' });
    expect(draft.registry.get(savedIdAtom)).toBe('Night');
    await settle();
    expect(shownName(draft)).toBe('Night');
    expect(draft.registry.get(savedIdAtom)).toBe('Night');
    expect(draft.registry.get(addressedAtom)).toBeNull();
  });

  it('says why the named workflow did not open and shows the built-in one', async () => {
    const draft = makeDraft(
      ({ path }) =>
        path === '/api/workflows/gone'
          ? refused(404, 'saved_workflow_not_found', 'This workflow is not saved any more.')
          : undefined,
      { addressed: 'gone' },
    );
    await settle();
    expect(errorText(draft)).toBe('This workflow is not saved any more.');
    expect(shownName(draft)).toBe('Explainer reel');
    expect(draft.registry.get(savedIdAtom)).toBeNull();
  });

  it('keeps the workflow of a job that answers late off the canvas of a new video', async () => {
    const draft = makeDraft();
    const release = draft.hold(isJobWorkflow);
    draft.registry.mount(openJobAtom);
    draft.registry.set(openJobAtom, 'abc');
    await settle();
    expect(shownName(draft)).toBeNull();
    draft.registry.set(newVideoAtom, null);
    await settle();
    release(ok(workflowNamed('Of the job')));
    await settle();
    expect(shownName(draft)).toBe('Explainer reel');
    expect(draft.registry.get(savedAtom)).toBeNull();
  });

  it.each([
    ['no template', ok([]), 'The API has no workflow template. Update it and try again.'],
    [
      'no API',
      'down' as const,
      'The Reelforge API is not running. Start it with bun run dev and try again.',
    ],
    [
      'an error body',
      refused(409, 'workflow_name_taken', "Another workflow is called 'Reel'."),
      "Another workflow is called 'Reel'.",
    ],
    [
      'an error without a usable body',
      { status: 422, body: { detail: [{ msg: 'field required' }] } },
      'The API answered with error 422. Check its terminal output and try again.',
    ],
  ])('says what is wrong with %s', async (_, reply, text) => {
    const draft = makeDraft(({ path }) =>
      path === '/api/workflows/templates' ? reply : undefined,
    );
    await settle();
    expect(errorText(draft)).toBe(text);
    expect(shownName(draft)).toBeNull();
  });
});

const jobAnswer = {
  topic: 'Tides',
  status: 'done',
  steps: [],
  scenes: [],
  video: null,
};
