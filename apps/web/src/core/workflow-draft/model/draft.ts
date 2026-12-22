import { Atom } from 'effect/reactivity';
import { cloudNote } from '../helpers/cloud-note';
import { change, discard, edited, isChanged, NO_EDITS, redo, undo } from '../helpers/edits';
import { sameFile } from '../helpers/identity';
import type { LoadedWorkflow, Workflow } from '../types';
import { jobTopicAtom, sourceReadyAtom } from './source';
import { addressedAtom, editsAtom, savedAtom } from './state';

export const builtInAtom = Atom.make((get) => get(sourceReadyAtom)?.builtIn ?? null);

export const savedIdAtom = Atom.make((get) => get(savedAtom)?.id ?? get(addressedAtom));

export const ownWorkflowAtom = Atom.make((get): Workflow | null => {
  const source = get(sourceReadyAtom);
  if (!source) return null;
  return source.jobId === null ? (get(savedAtom)?.workflow ?? source.builtIn) : source.job;
});

export const loadedAtom = Atom.make((get): LoadedWorkflow | null => {
  const source = get(sourceReadyAtom);
  const own = get(ownWorkflowAtom);
  return source && own ? { workflow: edited(own, get(editsAtom)), types: source.types } : null;
});

export const topicAtom = Atom.make((get) => get(editsAtom).topic ?? get(jobTopicAtom) ?? '');

export const changedAtom = Atom.make((get) =>
  isChanged(get(editsAtom), get(ownWorkflowAtom), get(jobTopicAtom)),
);

export const touchedAtom = Atom.make((get) => get(editsAtom).workflow !== null);

export const dirtyAtom = Atom.make((get) => {
  const loaded = get(loadedAtom);
  const kept = get(savedAtom)?.workflow ?? get(builtInAtom);
  return loaded !== null && kept !== null && !sameFile(loaded.workflow, kept);
});

export const keptAsBuiltInAtom = Atom.make((get) => get(savedAtom) === null && !get(dirtyAtom));

export const newVideoWorkflowAtom = Atom.make((get) => {
  const workflow = get(loadedAtom)?.workflow ?? null;
  const builtIn = get(builtInAtom);
  return workflow && builtIn && !sameFile(workflow, builtIn) ? workflow : null;
});

export const cloudNoteAtom = Atom.make((get) => {
  const loaded = get(loadedAtom);
  return loaded && cloudNote(loaded.workflow, loaded.types);
});

export const canUndoAtom = Atom.make((get) => get(editsAtom).past.length > 0);

export const canRedoAtom = Atom.make((get) => get(editsAtom).future.length > 0);

export const setTopicAtom = Atom.writable(
  () => null,
  (context, topic: string) => context.set(editsAtom, { ...context.get(editsAtom), topic }),
);

export const changeWorkflowAtom = Atom.writable(
  () => null,
  (context, next: { readonly workflow: Workflow; readonly key?: string | undefined }) =>
    context.set(editsAtom, change(context.get(editsAtom), next.workflow, next.key)),
);

export const undoAtom = Atom.writable(
  () => null,
  (context, _: null) => context.set(editsAtom, undo(context.get(editsAtom))),
);

export const redoAtom = Atom.writable(
  () => null,
  (context, _: null) => context.set(editsAtom, redo(context.get(editsAtom))),
);

export const discardAtom = Atom.writable(
  () => null,
  (context, _: null) =>
    context.set(editsAtom, discard(context.get(editsAtom), context.get(jobTopicAtom))),
);

export const clearEditsAtom = Atom.writable(
  () => null,
  (context, _: null) => context.set(editsAtom, NO_EDITS),
);
