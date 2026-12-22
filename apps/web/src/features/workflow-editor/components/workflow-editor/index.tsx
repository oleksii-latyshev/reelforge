import { useAtomValue } from '@effect/atom-react';
import { Fragment } from 'react';
import type { Job } from '@/core/api';
import { loadedAtom, sourceErrorAtom } from '@/core/workflow-draft';
import { CanvasFrame } from '../canvas-frame';
import { EditorArea } from '../editor-area';
import { RunActions } from '../run-actions';

export function WorkflowEditor({ job }: { job: Job | null }) {
  const loaded = useAtomValue(loadedAtom);
  const failure = useAtomValue(sourceErrorAtom);
  if (!loaded) return failure ? null : <CanvasFrame />;
  const canvas = job?.id ?? 'new';
  return (
    <Fragment key={canvas}>
      <RunActions canvas={canvas} job={job} />
      <EditorArea canvas={canvas} job={job} loaded={loaded} />
    </Fragment>
  );
}
