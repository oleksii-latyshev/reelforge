import { useEffect, useState } from 'react';
import { getNodeTypes, getWorkflow, type NodeType, type Workflow } from './api.js';
import { messageOf } from './message-of.js';

export type LoadedWorkflow = { workflow: Workflow; types: NodeType[] };
type State = { loaded: LoadedWorkflow | null; error: string | null };

const LOADING: State = { loaded: null, error: null };

/** The workflow of a job, or the default one for null; waits while `ready` is false. */
export function useWorkflow(jobId: string | null, ready: boolean): State {
  const [state, setState] = useState<State>(LOADING);

  useEffect(() => {
    if (!ready) return;
    let current = true;
    setState(LOADING);
    void Promise.all([getWorkflow(jobId), getNodeTypes()]).then(
      ([workflow, types]) => {
        if (current) setState({ loaded: { workflow, types }, error: null });
      },
      (reason: unknown) => {
        if (current) setState({ loaded: null, error: messageOf(reason) });
      },
    );
    return () => {
      current = false;
    };
  }, [jobId, ready]);

  return state;
}
