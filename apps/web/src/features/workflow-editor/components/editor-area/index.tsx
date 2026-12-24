import { useAtom, useAtomSet, useAtomValue } from '@effect/atom-react';
import { type KeyboardEvent, type RefObject, useRef } from 'react';
import { isFinal, type Job, type Step } from '@/core/api';
import {
  type Arrow,
  canRedoAtom,
  canUndoAtom,
  changedAtom,
  changeWorkflowAtom,
  type LoadedWorkflow,
  moveOnCanvas,
  redoAtom,
  undoAtom,
  unusedAtom,
  type Workflow,
} from '@/core/workflow-draft';
import * as editorState from '../../helpers/editor-state';
import { opensStep, stepCommand } from '../../helpers/step-key';
import {
  connectAtom,
  deleteArrowAtom,
  nudgeAtom,
  removeAtom,
  tidyUpAtom,
} from '../../model/commands';
import { critiquesAtom } from '../../model/critiques';
import { editorAtom } from '../../model/editor';
import { fullScreenAtom, toggleFullScreenAtom } from '../../model/full-screen';
import { AddStep } from '../add-step';
import { Canvas, type CanvasEdits } from '../canvas';
import { CanvasFrame } from '../canvas-frame';
import { SelectedPanel } from '../selected-panel';
import { UndoKeys } from '../undo-keys';

const NO_STEPS: readonly Step[] = [];

type History = Pick<CanvasEdits, 'onUndo' | 'onRedo'>;
type Props = { canvas: string; job: Job | null; loaded: LoadedWorkflow };

function useCanvasEdits(
  canvas: string,
  workflow: Workflow,
  history: History,
  onAdd: CanvasEdits['onAdd'],
): CanvasEdits {
  const change = useAtomSet(changeWorkflowAtom);
  const connect = useAtomSet(connectAtom);
  const deleteArrow = useAtomSet(deleteArrowAtom);
  const tidyUp = useAtomSet(tidyUpAtom);
  return {
    ...history,
    onAdd,
    onTidyUp: () => tidyUp({ canvas }),
    onMove: (id, position) => change({ workflow: moveOnCanvas(workflow, id, position) }),
    onConnect: (arrow) => connect({ canvas, arrow }),
    onDeleteArrow: (arrow) => deleteArrow({ canvas, arrow }),
  };
}

function useHistory(isRunning: boolean): History {
  const canUndo = useAtomValue(canUndoAtom);
  const canRedo = useAtomValue(canRedoAtom);
  const undo = useAtomSet(undoAtom);
  const redo = useAtomSet(redoAtom);
  return {
    onUndo: canUndo && !isRunning ? () => undo(null) : null,
    onRedo: canRedo && !isRunning ? () => redo(null) : null,
  };
}

function useFullScreen(canvas: string, frame: RefObject<HTMLDivElement | null>) {
  const fullScreen = useAtomValue(fullScreenAtom);
  const toggle = useAtomSet(toggleFullScreenAtom);
  return {
    fullScreen,
    onFullScreen: () => {
      if (frame.current) toggle({ canvas, element: frame.current });
    },
  };
}

export function EditorArea({ canvas, job, loaded }: Props) {
  const { workflow, types } = loaded;
  const [editor, setEditor] = useAtom(editorAtom(canvas));
  const isChanged = useAtomValue(changedAtom);
  const unused = useAtomValue(unusedAtom);
  const critiques = useAtomValue(critiquesAtom);
  const remove = useAtomSet(removeAtom);
  const frame = useRef<HTMLDivElement>(null);
  const isRunning = job !== null && !isFinal(job.status);
  const history = useHistory(isRunning);
  const nudge = useAtomSet(nudgeAtom);
  const fullScreen = useFullScreen(canvas, frame);
  const steps = job && !isChanged ? job.steps : NO_STEPS;
  const { selected, library: adding } = editor;

  function select(id: string | null): void {
    setEditor((state) => editorState.select(state, id));
  }

  function removeFromCanvas(id: string): void {
    remove({ canvas, id });
    frame.current?.focus();
  }

  function close(): void {
    select(null);
    if (!editor.takeFocus || !selected) return;
    frame.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${selected}"]`)?.focus();
  }

  function openLibrary(arrow: Arrow | null): void {
    const opener = document.activeElement;
    setEditor((state) => editorState.openLibrary(state, arrow, opener));
  }

  function closeLibrary(): void {
    setEditor(editorState.closeLibrary);
    if (adding?.opener instanceof HTMLElement) adding.opener.focus();
  }

  const edits = useCanvasEdits(canvas, workflow, history, openLibrary);

  function onStepKey(event: KeyboardEvent<HTMLDivElement>): void {
    const { target } = event;
    if (!(target instanceof HTMLElement) || !target.matches('.react-flow__node')) return;
    if (opensStep(event)) setEditor((state) => editorState.takeFocus(state, true));
    const command = stepCommand(event);
    if (!command || isRunning) return;
    const { id = '' } = target.dataset;
    if (command.kind === 'remove') removeFromCanvas(id);
    else nudge({ canvas, id, by: command.by });
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <CanvasFrame
      ref={frame}
      tabIndex={-1}
      onKeyDownCapture={onStepKey}
      onPointerDownCapture={() => setEditor((state) => editorState.takeFocus(state, false))}
    >
      <Canvas
        workflow={workflow}
        types={types}
        steps={steps}
        critiques={critiques}
        unused={unused}
        selected={selected}
        fitted={editor.fitted}
        onSelect={select}
        edits={isRunning ? null : edits}
        {...fullScreen}
      />
      <p className="sr-only" role="status">
        {editor.said}
      </p>
      {adding && !isRunning && (
        <AddStep canvas={canvas} loaded={loaded} arrow={adding.arrow} onClose={closeLibrary} />
      )}
      <SelectedPanel
        canvas={canvas}
        job={job}
        loaded={loaded}
        steps={steps}
        critiques={critiques}
        isRunning={isRunning}
        onDelete={removeFromCanvas}
        onClose={close}
      />
      <UndoKeys {...history} />
    </CanvasFrame>
  );
}
