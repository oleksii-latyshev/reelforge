import { describe, expect, it } from 'bun:test';
import { Cause, Effect, Exit, Layer } from 'effect';
import { type AsyncResult, type Atom, AtomRegistry, Reactivity } from 'effect/reactivity';
import type { Api, ApiFailure } from '@/core/api';
import {
  addSavedAtom,
  duplicateSavedAtom,
  removeSavedAtom,
  renameSavedAtom,
  savedListAtom,
} from '../model/atoms';
import { runtime } from '../model/runtime';
import { SavedWorkflowsService } from '../services/saved-workflows-service';
import { draftOf, fakeApi, unreachableApi } from './fake-api';

function makeRegistry(api: Layer.Layer<Api>) {
  const registry = AtomRegistry.make({
    initialValues: [
      [
        runtime.layer,
        SavedWorkflowsService.layer.pipe(Layer.provide(api), Layer.provideMerge(Reactivity.layer)),
      ],
    ],
  });
  registry.mount(savedListAtom);
  return registry;
}

type Registry = ReturnType<typeof makeRegistry>;

function names(registry: Registry) {
  return Effect.runPromise(
    AtomRegistry.getResult(registry, savedListAtom, { suspendOnWaiting: true }),
  ).then((list) => list.map(({ name }) => name));
}

function failureOf(
  registry: Registry,
  atom: Atom.Atom<AsyncResult.AsyncResult<unknown, ApiFailure>>,
) {
  return Effect.runPromiseExit(AtomRegistry.getResult(registry, atom)).then((exit) =>
    Exit.isFailure(exit) ? Cause.squash(exit.cause) : null,
  );
}

describe('saved workflows', () => {
  it('loads the list', async () => {
    const registry = makeRegistry(
      fakeApi([
        { id: 'a', name: 'Night' },
        { id: 'b', name: 'Day' },
      ]),
    );
    expect(await names(registry)).toEqual(['Night', 'Day']);
  });

  it('refreshes the list after removing one', async () => {
    const registry = makeRegistry(
      fakeApi([
        { id: 'a', name: 'Night' },
        { id: 'b', name: 'Day' },
      ]),
    );
    await names(registry);

    registry.set(removeSavedAtom, 'a');
    await Effect.runPromise(AtomRegistry.getResult(registry, removeSavedAtom));

    expect(await names(registry)).toEqual(['Day']);
  });

  it('refreshes the list after adding and duplicating', async () => {
    const registry = makeRegistry(fakeApi([{ id: 'a', name: 'Night' }]));
    await names(registry);

    registry.set(addSavedAtom, draftOf('Dusk'));
    await Effect.runPromise(AtomRegistry.getResult(registry, addSavedAtom));
    registry.set(duplicateSavedAtom, 'a');
    await Effect.runPromise(AtomRegistry.getResult(registry, duplicateSavedAtom));

    expect(await names(registry)).toEqual(['Night', 'Dusk', 'Night']);
  });

  it('fails a rename to a taken name with the API error code', async () => {
    const registry = makeRegistry(
      fakeApi([
        { id: 'a', name: 'Night' },
        { id: 'b', name: 'Day' },
      ]),
    );
    await names(registry);

    registry.set(renameSavedAtom, { savedId: 'b', name: 'Night' });
    const failure = await failureOf(registry, renameSavedAtom);

    expect(failure).toMatchObject({ _tag: 'ApiError', code: 'workflow_name_taken' });
    expect(await names(registry)).toEqual(['Night', 'Day']);
  });

  it('reports an unreachable API as ApiUnreachable', async () => {
    const registry = makeRegistry(unreachableApi());
    registry.set(removeSavedAtom, 'a');
    const failure = await failureOf(registry, removeSavedAtom);
    expect(failure).toMatchObject({ _tag: 'ApiUnreachable' });
  });
});
