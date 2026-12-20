import { useEffect, useRef, useState } from 'react';
import { checkWorkflow, type Workflow, type WorkflowCheck } from './api.js';
import { meaning } from './workflow-edits.js';

/**
 * The API's check of the workflow on screen. While it checks a change, `last` is still the answer
 * before it, so the lines above the canvas do not flicker, and `current` is null.
 */
export function useCheck(workflow: Workflow | null): {
  current: WorkflowCheck | null;
  last: WorkflowCheck | null;
} {
  const [answer, setAnswer] = useState<{ key: string; check: WorkflowCheck } | null>(null);
  const latest = useRef(workflow);
  latest.current = workflow;
  // Moving a step or typing the topic changes nothing the API checks.
  const key = workflow && meaning(workflow);

  useEffect(() => {
    if (key === null || latest.current === null) return;
    let current = true;
    checkWorkflow(latest.current).then(
      (check) => {
        if (current) setAnswer({ key, check });
      },
      // Without an answer there is no memory line; Run still says what is wrong.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [key]);

  const last = answer?.check ?? null;
  return { current: answer?.key === key ? last : null, last };
}
