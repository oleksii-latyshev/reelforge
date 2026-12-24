import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import type { SavedWorkflow as StoredWorkflow } from '@/core/api';
import { newVideoAtom } from '@/core/current-job';
import { NO_EDITS, restart, settle } from '../helpers/edits';
import { portable } from '../helpers/identity';
import { SavedWorkflowsService } from '../services/saved-workflows-service';
import { toSaved } from '../services/wire';
import type { Template } from '../services/workflow-service';
import type { SavedWorkflow, Workflow } from '../types';
import { inPlace, type Outcome, type Place, resetActionAtom } from './action';
import { dirtyAtom, loadedAtom, ownWorkflowAtom } from './draft';
import { draftRuntime } from './runtime';
import { jobTopicAtom } from './source';
import {
  addressedAtom,
  canvasVersionAtom,
  editsAtom,
  latestRequestAtom,
  leavingAtom,
  type Replacement,
  savedAtom,
} from './state';

function apply(context: Atom.WriteContext<null>, next: Replacement): void {
  switch (next.kind) {
    case 'canvas': {
      const jobTopic = context.get(jobTopicAtom);
      context.set(savedAtom, next.saved);
      context.set(editsAtom, restart(context.get(editsAtom), next.workflow, jobTopic));
      context.set(newVideoAtom, null);
      context.set(canvasVersionAtom, context.get(canvasVersionAtom) + 1);
      return;
    }
    case 'new-video':
      next.onLeft();
      context.set(editsAtom, NO_EDITS);
      context.set(newVideoAtom, null);
  }
}

const replaceAtom = Atom.writable(
  () => null,
  (context: Atom.WriteContext<null>, next: Replacement) => {
    context.set(latestRequestAtom, context.get(latestRequestAtom) + 1);
    context.set(addressedAtom, null);
    if (!context.get(dirtyAtom)) return apply(context, next);
    context.set(resetActionAtom, 'leave');
    context.set(leavingAtom, next);
  },
);

export const openBuiltInAtom = Atom.writable(
  () => null,
  (context, _: null) => context.set(replaceAtom, { kind: 'canvas', saved: null, workflow: null }),
);

export const openTemplateAtom = Atom.writable(
  () => null,
  (context, { workflow }: Template) =>
    context.set(replaceAtom, { kind: 'canvas', saved: null, workflow }),
);

export const startNewVideoAtom = Atom.writable(
  () => null,
  (context, { onLeft }: { readonly onLeft: () => void }) =>
    context.set(replaceAtom, { kind: 'new-video', onLeft }),
);

export const proceedAtom = Atom.writable(
  () => null,
  (context: Atom.WriteContext<null>, _: null) => {
    const next = context.get(leavingAtom);
    if (!next) return;
    context.set(leavingAtom, null);
    apply(context, next);
  },
);

export const stayAtom = Atom.writable(
  () => null,
  (context, _: null) => context.set(leavingAtom, null),
);

type Opened = { readonly saved: SavedWorkflow | null; readonly workflow: Workflow | null };

export function replacingCanvas<E, R>(request: Effect.Effect<Opened, E, R>) {
  return Effect.gen(function* () {
    const turn = (yield* Atom.get(latestRequestAtom)) + 1;
    yield* Atom.set(latestRequestAtom, turn);
    const opened = yield* request;
    if ((yield* Atom.get(latestRequestAtom)) !== turn) return;
    yield* Atom.set(replaceAtom, { kind: 'canvas', ...opened });
  });
}

export const openSavedAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('openSaved')(function* ({
      savedId,
      ...outcome
    }: Outcome & { readonly savedId: string }) {
      const saved = yield* SavedWorkflowsService;
      const opened = saved
        .get(savedId)
        .pipe(Effect.map((stored) => ({ saved: toSaved(stored), workflow: null })));
      yield* inPlace('dialog', { ...outcome, isLatestWins: true }, replacingCanvas(opened));
    }),
    { concurrent: true },
  ),
);

const keepAs = Effect.fn('keepAs')(function* (result: SavedWorkflow, own: Workflow) {
  const edits = yield* Atom.get(editsAtom);
  yield* Atom.set(editsAtom, settle(edits, own, result.name));
  yield* Atom.set(savedAtom, result);
});

const save = Effect.fn('save')(function* (newName: string | undefined) {
  const service = yield* SavedWorkflowsService;
  const loaded = yield* Atom.get(loadedAtom);
  const own = yield* Atom.get(ownWorkflowAtom);
  if (!loaded || !own) return;
  const saved = yield* Atom.get(savedAtom);
  const version = yield* Atom.get(canvasVersionAtom);
  const copy = {
    ...portable(loaded.workflow),
    ...(newName === undefined ? {} : { name: newName }),
  };
  const stored = yield* saved && newName === undefined
    ? service.replace(saved.id, copy)
    : service.add(copy);
  if ((yield* Atom.get(canvasVersionAtom)) === version) yield* keepAs(toSaved(stored), own);
});

export const saveAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('saveWorkflow')(function* ({
      place,
      name,
      ...outcome
    }: Outcome & { readonly place: Place; readonly name?: string }) {
      yield* inPlace(place, outcome, save(name));
    }),
    { concurrent: true },
  ),
);

export const followRename = Effect.fn('followRename')(function* (stored: StoredWorkflow) {
  const saved = yield* Atom.get(savedAtom);
  const own = yield* Atom.get(ownWorkflowAtom);
  if (stored.id !== saved?.id || !own) return;
  yield* keepAs(toSaved(stored), own);
});

export const followRemoval = Effect.fn('followRemoval')(function* (savedId: string) {
  const saved = yield* Atom.get(savedAtom);
  const loaded = yield* Atom.get(loadedAtom);
  const own = yield* Atom.get(ownWorkflowAtom);
  if (savedId !== saved?.id || !loaded || !own) return;
  const edits = yield* Atom.get(editsAtom);
  yield* Atom.set(editsAtom, settle(edits, own, loaded.workflow.name));
  yield* Atom.set(savedAtom, null);
});
