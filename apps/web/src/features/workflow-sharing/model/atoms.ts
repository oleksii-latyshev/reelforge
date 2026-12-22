import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { BrowserFiles } from '@/core/browser-files';
import {
  draftRuntime,
  inPlace,
  loadedAtom,
  portable,
  replacingCanvas,
  type Workflow,
  WorkflowService,
} from '@/core/workflow-draft';
import { fileName, toFile } from '../helpers/workflow-file';

const onCanvas = Effect.fn('onCanvas')(function* <A, E, R>(
  share: (workflow: Workflow) => Effect.Effect<A, E, R>,
) {
  const loaded = yield* Atom.get(loadedAtom);
  if (loaded) yield* share(loaded.workflow);
});

export const exportAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('exportWorkflow')(function* (_: null) {
      const files = yield* BrowserFiles;
      const download = onCanvas((workflow) =>
        files.download({
          name: fileName(workflow),
          text: toFile(workflow),
          type: 'application/json',
        }),
      );
      yield* inPlace('dialog', { done: 'Exported to your downloads.' }, download);
    }),
    { concurrent: true },
  ),
);

export const copyAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('copyWorkflow')(function* (_: null) {
      const files = yield* BrowserFiles;
      const copy = onCanvas((workflow) => files.copyText(toFile(workflow)));
      yield* inPlace('dialog', { done: 'Copied as JSON.' }, copy);
    }),
    { concurrent: true },
  ),
);

export const importAtom = Atom.keepAlive(
  draftRuntime.fn(
    Effect.fn('importWorkflow')(function* (chosen: {
      readonly file: Blob;
      readonly onDone?: () => void;
    }) {
      const workflows = yield* WorkflowService;
      const imported = workflows
        .importFile(chosen.file)
        .pipe(Effect.map((workflow) => ({ saved: null, workflow: portable(workflow) })));
      yield* inPlace('dialog', { onDone: chosen.onDone }, replacingCanvas(imported));
    }),
    { concurrent: true },
  ),
);
