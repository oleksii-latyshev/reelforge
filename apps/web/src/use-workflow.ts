import { useEffect, useMemo, useState } from 'react';
import { getNodeTypes, getWorkflow, type NodeType, type Workflow } from './api.js';
import { messageOf } from './message-of.js';
import { type SavedWorkflow, useSavedCommands } from './saved-workflow.js';

export type LoadedWorkflow = { workflow: Workflow; types: NodeType[] };
type State = {
  base: { types: NodeType[]; builtIn: Workflow; job: Workflow | null } | null;
  error: string | null;
};

const LOADING: State = { base: null, error: null };

export type Source = {
  /** The workflow before any change: the job's, the saved one or the built-in one. */
  loaded: LoadedWorkflow | null;
  builtIn: Workflow | null;
  /** The saved workflow that Save writes to; a job can be a run of it. */
  saved: SavedWorkflow | null;
  savedId: string | null;
  setSaved: (saved: SavedWorkflow | null) => void;
  error: string | null;
};

/** The workflow of a job or, for null, of a new video; waits while `ready` is false. */
export function useWorkflow(jobId: string | null, first: string | null, ready: boolean): Source {
  const [{ base, error }, setState] = useState<State>(LOADING);
  const commands = useSavedCommands();
  const [saved, setSaved] = useState<SavedWorkflow | null>(null);
  // The address names a saved workflow before it is loaded.
  const [waiting, setWaiting] = useState(first);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `waiting` is loaded once, at the start.
  useEffect(() => {
    if (!ready) return;
    let current = true;
    setState(LOADING);
    const open = waiting === null ? null : commands.get(waiting).catch(messageOf);
    const job = jobId === null ? null : getWorkflow(jobId);
    void Promise.all([getWorkflow(null), getNodeTypes(), job, open]).then(
      ([builtIn, types, job, opened]) => {
        if (!current) return;
        const problem = typeof opened === 'string' && jobId === null ? opened : null;
        setState({ base: { builtIn, types, job }, error: problem });
        if (opened && typeof opened !== 'string') setSaved(opened);
        setWaiting(null);
      },
      (reason: unknown) => {
        if (current) setState({ base: null, error: messageOf(reason) });
      },
    );
    return () => {
      current = false;
    };
  }, [jobId, ready]);

  const types = base?.types ?? null;
  const workflow = base && (jobId === null ? (saved?.workflow ?? base.builtIn) : base.job);
  const loaded = useMemo(() => workflow && types && { workflow, types }, [workflow, types]);
  return {
    loaded,
    builtIn: base?.builtIn ?? null,
    saved,
    savedId: saved?.id ?? waiting,
    setSaved,
    error,
  };
}
