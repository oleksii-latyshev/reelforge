import { useMemo, useState } from 'react';
import type { Workflow, WorkflowCheck } from './api.js';
import { missing, problemLine } from './graph-edits.js';
import { useCheck } from './use-check.js';
import type { LoadedWorkflow } from './use-workflow.js';
import {
  change,
  cloudNote,
  type Edits,
  edited,
  isChanged,
  NO_EDITS,
  redo,
  settle,
  undo,
} from './workflow-edits.js';

const NONE: string[] = [];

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
  /** The first step that keeps it from running. */
  unready: string | null;
  /** The steps whose result nothing uses. */
  unused: string[];
  /** The API's last check; null until the first answer. */
  check: WorkflowCheck | null;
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
  /** Keeps the changes when the workflow under them is saved, renamed or deleted. */
  settle: (name: string) => void;
  /** Starts again on a new video with another workflow, null for the one it opens with. */
  restart: (workflow: Workflow | null) => void;
};

/** The changes to the workflow of a job or, without a topic of a job, to the default one. */
export function useEdits(own: LoadedWorkflow | null, jobTopic: string | null): WorkflowState {
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const loaded = useMemo(
    () => own && { ...own, workflow: edited(own.workflow, edits) },
    [own, edits],
  );
  const { current, last } = useCheck(loaded?.workflow ?? null);
  // An input that nothing is joined to shows at once; the API finds the rest.
  const problem =
    loaded && (problemLine(loaded.workflow, loaded.types) ?? current?.problems[0]?.message ?? null);
  return {
    loaded,
    topic: edits.topic ?? jobTopic ?? '',
    changed: isChanged(edits, own?.workflow ?? null, jobTopic),
    edited: edits.workflow !== null,
    problem,
    unready: loaded && (firstMissing(loaded) ?? current?.problems[0]?.node ?? null),
    unused: last?.unused ?? NONE,
    check: last,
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
    settle: (name) => own && setEdits((current) => settle(current, own.workflow, name)),
    restart: (workflow) =>
      setEdits(({ topic }) => {
        const fresh = { ...NO_EDITS, topic: topic ?? jobTopic };
        return workflow ? change(fresh, workflow) : fresh;
      }),
  };
}

function firstMissing({ workflow, types }: LoadedWorkflow): string | undefined {
  const needs = missing(workflow, types);
  return workflow.nodes.find(({ id }) => needs.has(id))?.id;
}
