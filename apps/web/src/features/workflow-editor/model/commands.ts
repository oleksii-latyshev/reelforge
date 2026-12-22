import { Atom } from 'effect/reactivity';
import {
  type Arrow,
  addNote,
  addStep,
  canvasId,
  changeWorkflowAtom,
  connect,
  connections,
  deleteArrow,
  deleteNote,
  deleteStep,
  findNote,
  join,
  type LoadedWorkflow,
  loadedAtom,
  moveOnCanvas,
  type NodeType,
  placeOf,
  stepName,
  tidyUp,
  type WorkflowNode,
} from '@/core/workflow-draft';
import { type EditorState, open, say, select, showAll } from '../helpers/editor-state';
import { editorAtom } from './editor';

type OnCanvas = { readonly canvas: string };

function command<Input extends OnCanvas>(
  run: (context: Atom.WriteContext<null>, input: Input, loaded: LoadedWorkflow) => void,
) {
  return Atom.writable(
    () => null,
    (context, input: Input) => {
      const loaded = context.get(loadedAtom);
      if (loaded) run(context, input, loaded);
    },
  );
}

function update(
  context: Atom.WriteContext<null>,
  canvas: string,
  next: (state: EditorState) => EditorState,
): void {
  const editor = editorAtom(canvas);
  context.set(editor, next(context.get(editor)));
}

function nameOf(step: WorkflowNode | undefined, id: string, types: readonly NodeType[]): string {
  return step ? stepName(step, types) : id;
}

export const addStepAtom = command(
  (
    context,
    input: OnCanvas & { readonly type: NodeType; readonly arrow: Arrow | null },
    { workflow, types },
  ) => {
    const added = addStep(workflow, types, input.type, input.arrow);
    context.set(changeWorkflowAtom, { workflow: added.workflow });
    update(context, input.canvas, (state) =>
      open(say(state, `${input.type.title} added.`), added.id),
    );
  },
);

export const addNoteAtom = command((context, { canvas }: OnCanvas, { workflow }) => {
  const added = addNote(workflow);
  context.set(changeWorkflowAtom, { workflow: added.workflow });
  update(context, canvas, (state) => open(say(state, 'Note added.'), canvasId(added.note)));
});

export const removeAtom = command(
  (context, { canvas, id }: OnCanvas & { readonly id: string }, { workflow, types }) => {
    const note = findNote(workflow, id);
    const step = workflow.nodes.find((candidate) => candidate.id === id);
    const name = note ? 'Note' : nameOf(step, id, types);
    const next = note ? deleteNote(workflow, note.id) : deleteStep(workflow, id);
    context.set(changeWorkflowAtom, { workflow: next });
    update(context, canvas, (state) =>
      select(say(state, `${name} deleted. Undo brings it back.`), null),
    );
  },
);

export const nudgeAtom = command(
  (
    context,
    { id, by }: OnCanvas & { readonly id: string; readonly by: { x: number; y: number } },
    { workflow },
  ) => {
    const at = placeOf(workflow, id);
    if (!at) return;
    const position = { x: at.x + by.x, y: at.y + by.y };
    context.set(changeWorkflowAtom, {
      workflow: moveOnCanvas(workflow, id, position),
      key: `move ${id}`,
    });
  },
);

export const connectAtom = command(
  (context, { canvas, arrow }: OnCanvas & { readonly arrow: Arrow }, { workflow, types }) => {
    const ports = join(workflow, types, arrow);
    if (!ports) return;
    const next = connect(workflow, ports);
    context.set(changeWorkflowAtom, { workflow: next });
    const isDrawn = connections(next, null).some(
      ({ source, target }) => source === arrow.source && target === arrow.target,
    );
    if (!isDrawn) update(context, canvas, (state) => select(state, arrow.target));
  },
);

export const deleteArrowAtom = command(
  (context, { canvas, arrow }: OnCanvas & { readonly arrow: Arrow }, { workflow }) => {
    context.set(changeWorkflowAtom, { workflow: deleteArrow(workflow, arrow) });
    update(context, canvas, (state) => say(state, 'Connection deleted. Undo brings it back.'));
  },
);

export const tidyUpAtom = command((context, { canvas }: OnCanvas, { workflow }) => {
  context.set(changeWorkflowAtom, { workflow: tidyUp(workflow) });
  update(context, canvas, showAll);
});
