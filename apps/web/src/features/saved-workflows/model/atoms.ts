import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import type { Draft } from '@/core/api';
import { SavedWorkflowsService } from '../services/saved-workflows-service';
import { runtime } from './runtime';

const SAVED_WORKFLOWS = ['saved-workflows'];

export const savedListAtom = runtime
  .atom(
    Effect.gen(function* () {
      const service = yield* SavedWorkflowsService;
      return yield* service.list;
    }),
  )
  .pipe(Atom.runtime.withReactivity(SAVED_WORKFLOWS));

export const getSavedAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('getSaved')(function* (savedId: string) {
      const service = yield* SavedWorkflowsService;
      return yield* service.get(savedId);
    }),
  ),
);

export const addSavedAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('addSaved')(function* (draft: Draft) {
      const service = yield* SavedWorkflowsService;
      return yield* service.add(draft);
    }),
    { reactivityKeys: SAVED_WORKFLOWS },
  ),
);

export const replaceSavedAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('replaceSaved')(function* (change: {
      readonly savedId: string;
      readonly draft: Draft;
    }) {
      const service = yield* SavedWorkflowsService;
      return yield* service.replace(change.savedId, change.draft);
    }),
    { reactivityKeys: SAVED_WORKFLOWS },
  ),
);

export const removeSavedAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('removeSaved')(function* (savedId: string) {
      const service = yield* SavedWorkflowsService;
      yield* service.remove(savedId);
    }),
    { reactivityKeys: SAVED_WORKFLOWS },
  ),
);

export const renameSavedAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('renameSaved')(function* (change: {
      readonly savedId: string;
      readonly name: string;
    }) {
      const service = yield* SavedWorkflowsService;
      const stored = yield* service.get(change.savedId);
      return yield* service.replace(change.savedId, { ...stored.workflow, name: change.name });
    }),
    { reactivityKeys: SAVED_WORKFLOWS },
  ),
);

export const duplicateSavedAtom = Atom.keepAlive(
  runtime.fn(
    Effect.fn('duplicateSaved')(function* (savedId: string) {
      const service = yield* SavedWorkflowsService;
      const stored = yield* service.get(savedId);
      return yield* service.add(stored.workflow);
    }),
    { reactivityKeys: SAVED_WORKFLOWS },
  ),
);
