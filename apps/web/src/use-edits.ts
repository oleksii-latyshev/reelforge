import { useMemo, useState } from 'react';
import type { Workflow } from './api.js';
import { problemLine } from './graph-edits.js';
import type { LoadedWorkflow } from './use-workflow.js';
import {
  change,
  cloudNote,
  type Edits,
  edited,
  isChanged,
  NO_EDITS,
  redo,
  undo,
} from './workflow-edits.js';

export type WorkflowState = {
  /** The workflow as it is on the canvas; null until it is loaded. */
  loaded: LoadedWorkflow | null;
  topic: string;
  /** It differs from what the job ran. */
  changed: boolean;
  /** The graph was touched, if only to move a step. */
  edited: boolean;
  /** Why it cannot run: "Motion needs Depth." */
  problem: string | null;
  /** The steps that run in the cloud. */
  note: string | null;
  setTopic: (topic: string) => void;
  /** Changes in a row with the same key are one step of Undo. */
  change: (workflow: Workflow, key?: string) => void;
  /** Null when there is nothing to take back or repeat. */
  undo: (() => void) | null;
  redo: (() => void) | null;
  discard: () => void;
  clear: () => void;
};

/** The changes to the workflow of a job or, without a topic of a job, to the default one. */
export function useEdits(own: LoadedWorkflow | null, jobTopic: string | null): WorkflowState {
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const loaded = useMemo(
    () => own && { ...own, workflow: edited(own.workflow, edits) },
    [own, edits],
  );
  return {
    loaded,
    topic: edits.topic ?? jobTopic ?? '',
    changed: isChanged(edits, own?.workflow ?? null, jobTopic),
    edited: edits.workflow !== null,
    problem: loaded && problemLine(loaded.workflow, loaded.types),
    note: loaded && cloudNote(loaded.workflow, loaded.types),
    setTopic: (topic) => setEdits((current) => ({ ...current, topic })),
    change: (workflow, key) => setEdits((current) => change(current, workflow, key)),
    undo: edits.past.length > 0 ? () => setEdits(undo) : null,
    redo: edits.future.length > 0 ? () => setEdits(redo) : null,
    discard: () =>
      setEdits((current) => ({
        ...change(current, null),
        topic: jobTopic === null ? current.topic : null,
      })),
    clear: () => setEdits(NO_EDITS),
  };
}
