import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import {
  draftRuntime,
  followRemoval,
  followRename,
  inPlace,
  resetActionAtom,
  SAVED_WORKFLOWS,
  SavedWorkflowsService,
  type Template,
  WorkflowService,
} from '@/core/workflow-draft';

export const savedListAtom = draftRuntime
  .atom(
    Effect.gen(function* () {
      const service = yield* SavedWorkflowsService;
      return yield* service.list;
    }),
  )
  .pipe(Atom.runtime.withReactivity(SAVED_WORKFLOWS));

export const templatesAtom = Atom.keepAlive(Atom.make<readonly Template[]>([]));

const refreshTemplatesAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('refreshTemplates')(function* (_: null) {
      const workflows = yield* WorkflowService;
      const refresh = workflows.templates.pipe(
        Effect.flatMap((templates) => Atom.set(templatesAtom, templates.slice(1))),
      );
      yield* inPlace('dialog', {}, refresh);
    }),
    { concurrent: true },
  ),
);

export const openDialogAtom = Atom.writable(
  () => null,
  (context, _: null) => {
    context.set(resetActionAtom, 'dialog');
    context.set(refreshTemplatesAtom, null);
  },
);

export const renameSavedAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('renameSaved')(function* (change: {
      readonly savedId: string;
      readonly name: string;
      readonly onDone?: () => void;
    }) {
      const service = yield* SavedWorkflowsService;
      const rename = Effect.gen(function* () {
        const stored = yield* service.get(change.savedId);
        const draft = { ...stored.workflow, name: change.name };
        yield* followRename(yield* service.replace(change.savedId, draft));
      });
      yield* inPlace('dialog', { done: 'Renamed.', onDone: change.onDone }, rename);
    }),
    { concurrent: true },
  ),
);

export const duplicateSavedAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('duplicateSaved')(function* (savedId: string) {
      const service = yield* SavedWorkflowsService;
      const duplicate = service
        .get(savedId)
        .pipe(Effect.flatMap((stored) => service.add(stored.workflow)));
      yield* inPlace('dialog', { done: 'Duplicated.' }, duplicate);
    }),
    { concurrent: true },
  ),
);

export const removeSavedAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('removeSaved')(function* (removed: {
      readonly savedId: string;
      readonly name: string;
    }) {
      const service = yield* SavedWorkflowsService;
      const remove = service
        .remove(removed.savedId)
        .pipe(Effect.andThen(followRemoval(removed.savedId)));
      yield* inPlace('dialog', { done: `“${removed.name}” deleted.` }, remove);
    }),
    { concurrent: true },
  ),
);
