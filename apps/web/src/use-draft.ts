import { useAtomSet, useAtomValue } from '@effect/atom-react';
import type { Job } from '@/core/api';
import { createJobAtom } from '@/core/current-job';
import {
  canRedoAtom,
  canUndoAtom,
  changedAtom,
  changeWorkflowAtom,
  checkAtom,
  clearEditsAtom,
  cloudNoteAtom,
  discardAtom,
  type LoadedWorkflow,
  loadedAtom,
  newVideoWorkflowAtom,
  problemAtom,
  redoAtom,
  setTopicAtom,
  topicAtom,
  undoAtom,
  unreadyAtom,
  unusedAtom,
  type Workflow,
} from '@/core/workflow-draft';

export type WorkflowState = ReturnType<typeof useDraft>;

export function useDraft(job: Job | null) {
  const loaded: LoadedWorkflow | null = useAtomValue(loadedAtom);
  const topic = useAtomValue(topicAtom);
  const problem = useAtomValue(problemAtom);
  const own = useAtomValue(newVideoWorkflowAtom);
  const canUndo = useAtomValue(canUndoAtom);
  const canRedo = useAtomValue(canRedoAtom);
  const create = useAtomSet(createJobAtom, { mode: 'promiseExit' });
  const clear = useAtomSet(clearEditsAtom);
  const change = useAtomSet(changeWorkflowAtom);
  const setTopic = useAtomSet(setTopicAtom);
  const undo = useAtomSet(undoAtom);
  const redo = useAtomSet(redoAtom);
  const discard = useAtomSet(discardAtom);
  const changed = useAtomValue(changedAtom);
  const unready = useAtomValue(unreadyAtom);
  const unused = useAtomValue(unusedAtom);
  const check = useAtomValue(checkAtom);
  const note = useAtomValue(cloudNoteAtom);

  async function run(): Promise<void> {
    if (problem) return;
    // The built-in workflow is the API's to fill in; any other one is sent.
    const workflow = job ? (loaded?.workflow ?? null) : own;
    await create({ topic: topic.trim(), workflow, onCreated: () => clear(null) });
  }

  return {
    loaded,
    topic,
    problem,
    changed,
    unready,
    unused,
    check,
    note,
    run,
    setTopic,
    change: (workflow: Workflow, key?: string) => change({ workflow, key }),
    undo: canUndo ? () => undo(null) : null,
    redo: canRedo ? () => redo(null) : null,
    discard: () => discard(null),
  };
}
