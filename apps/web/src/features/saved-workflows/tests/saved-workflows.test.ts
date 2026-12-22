import { describe, expect, it } from 'bun:test';
import { Effect } from 'effect';
import { AtomRegistry } from 'effect/reactivity';
import {
  actionAtom,
  draftErrorMessage,
  loadedAtom,
  openSavedAtom,
  savedAtom,
} from '@/core/workflow-draft';
import {
  duplicateSavedAtom,
  openDialogAtom,
  removeSavedAtom,
  renameSavedAtom,
  savedListAtom,
  templatesAtom,
} from '../model/atoms';
import { makeDraft, ok, type Reply, settle, workflowNamed } from './fake-api';

function aSaved(id: string, name: string) {
  return { id, name, updated_at: '2026-01-01T00:00:00Z', workflow: workflowNamed(name) };
}

function refused(name: string): Reply {
  const message = `Another workflow is called '${name}'.`;
  return { status: 409, body: { code: 'workflow_name_taken', message } };
}

type Saved = ReturnType<typeof aSaved>;

function answerList(store: Saved[], method: string, body: unknown): Reply {
  if (method === 'GET') return ok(store);
  const created = aSaved(`new-${store.length}`, (body as { name: string }).name);
  store.push(created);
  return ok(created);
}

function answerOne(store: Saved[], found: Saved, method: string, body: unknown): Reply {
  if (method === 'GET') return ok(found);
  if (method === 'DELETE') {
    store.splice(store.indexOf(found), 1);
    return { status: 204, body: null };
  }
  const { name } = body as { name: string };
  if (store.some((one) => one !== found && one.name === name)) return refused(name);
  Object.assign(found, aSaved(found.id, name));
  return ok(found);
}

function aStore(names: string[]) {
  const store = names.map((name) => aSaved(name.toLowerCase(), name));
  const draft = makeDraft(({ method, path, body }) => {
    if (path === '/api/workflows') return answerList(store, method, body);
    const found = store.find((one) => one.id === path.split('/')[3]);
    return found && answerOne(store, found, method, body);
  });
  draft.registry.mount(savedListAtom);
  draft.registry.mount(templatesAtom);
  return draft;
}

type Draft = ReturnType<typeof aStore>;

async function names({ registry }: Draft) {
  await settle();
  const list = await Effect.runPromise(
    AtomRegistry.getResult(registry, savedListAtom, { suspendOnWaiting: true }),
  );
  return list.map(({ name }) => name);
}

function said({ registry }: Draft) {
  return registry.get(actionAtom('dialog')).said;
}

describe('saved workflows', () => {
  it('loads the list', async () => {
    expect(await names(aStore(['Night', 'Day']))).toEqual(['Night', 'Day']);
  });

  it('reads the built-in workflows after the default one when the dialog opens', async () => {
    const draft = aStore([]);
    draft.registry.set(openDialogAtom, null);
    await settle();
    expect(draft.registry.get(templatesAtom).map(({ id }) => id)).toEqual(['with-critic']);
  });

  it('removes once for a double click', async () => {
    const draft = aStore(['Night', 'Day']);
    await names(draft);
    const release = draft.hold(({ method }) => method === 'DELETE');
    draft.registry.set(removeSavedAtom, { savedId: 'night', name: 'Night' });
    draft.registry.set(removeSavedAtom, { savedId: 'night', name: 'Night' });
    await settle();
    release({ status: 204, body: null });
    await settle();
    expect(said(draft)).toBe('“Night” deleted.');
    expect(draft.sent('DELETE', '/api/workflows/night')).toHaveLength(1);
  });

  it('reads the list again after a removal', async () => {
    const draft = aStore(['Night', 'Day']);
    await names(draft);
    draft.registry.set(removeSavedAtom, { savedId: 'night', name: 'Night' });
    expect(await names(draft)).toEqual(['Day']);
  });

  it('reads the list again after duplicating', async () => {
    const draft = aStore(['Night']);
    await names(draft);
    draft.registry.set(duplicateSavedAtom, 'night');
    expect(await names(draft)).toEqual(['Night', 'Night']);
  });

  it('duplicates once for a double click', async () => {
    const draft = aStore(['Night']);
    await names(draft);
    const release = draft.hold(({ method }) => method === 'POST');
    draft.registry.set(duplicateSavedAtom, 'night');
    draft.registry.set(duplicateSavedAtom, 'night');
    await settle();
    release(ok(aSaved('copy', 'Night 2')));
    await settle();
    expect(draft.sent('POST', '/api/workflows')).toHaveLength(1);
    expect(said(draft)).toBe('Duplicated.');
  });

  it('renames the open workflow on the canvas too, once for a double click', async () => {
    const draft = aStore(['Night']);
    await settle();
    draft.registry.set(openSavedAtom, { savedId: 'night' });
    await settle();
    let closed = 0;
    const rename = { savedId: 'night', name: 'Dusk', onDone: () => closed++ };
    const release = draft.hold(({ method }) => method === 'PUT');
    draft.registry.set(renameSavedAtom, rename);
    draft.registry.set(renameSavedAtom, rename);
    await settle();
    release(ok(aSaved('night', 'Dusk')));
    await settle();
    expect(draft.sent('PUT', '/api/workflows/night')).toHaveLength(1);
    expect(closed).toBe(1);
    expect(draft.registry.get(loadedAtom)?.workflow.name).toBe('Dusk');
    expect(draft.registry.get(savedAtom)?.name).toBe('Dusk');
  });

  it('keeps a deleted open workflow on the canvas as not saved', async () => {
    const draft = aStore(['Night']);
    await settle();
    draft.registry.set(openSavedAtom, { savedId: 'night' });
    await settle();
    draft.registry.set(removeSavedAtom, { savedId: 'night', name: 'Night' });
    await settle();
    expect(draft.registry.get(savedAtom)).toBeNull();
    expect(draft.registry.get(loadedAtom)?.workflow.name).toBe('Night');
  });

  it('fails a rename to a taken name with the text of the API', async () => {
    const draft = aStore(['Night', 'Day']);
    await names(draft);
    draft.registry.set(renameSavedAtom, { savedId: 'day', name: 'Night' });
    expect(await names(draft)).toEqual(['Night', 'Day']);
    const { failure } = draft.registry.get(actionAtom('dialog'));
    expect(failure && draftErrorMessage(failure)).toBe("Another workflow is called 'Night'.");
  });
});
