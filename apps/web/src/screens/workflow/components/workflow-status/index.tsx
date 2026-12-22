import { useAtomValue } from '@effect/atom-react';
import { isFinal, type Job } from '@/core/api';
import {
  changedAtom,
  checkAtom,
  checkNotes,
  cloudNoteAtom,
  keptAsBuiltInAtom,
  loadedAtom,
  makesVideo,
  problemAtom,
} from '@/core/workflow-draft';
import { Footnote } from '@/shared/ui/footnote';
import { describeView } from '../../helpers/describe-view';

export function WorkflowStatus({ job }: { job: Job | null }) {
  const loaded = useAtomValue(loadedAtom);
  const check = useAtomValue(checkAtom);
  const note = useAtomValue(cloudNoteAtom);
  const problem = useAtomValue(problemAtom);
  const isChanged = useAtomValue(changedAtom);
  const isBuiltIn = useAtomValue(keptAsBuiltInAtom);
  const isVideo = !loaded || makesVideo(loaded.workflow, loaded.types);
  const isRunning = job !== null && !isFinal(job.status);
  const notes =
    loaded && check && !isRunning ? checkNotes(check, loaded.workflow, loaded.types) : null;
  return (
    <>
      <p className="text-callout m-0 mb-1" role="status">
        {problem
          ? `It cannot run yet: ${problem}`
          : describeView({ job, isChanged, isVideo, isBuiltIn })}
      </p>
      {note && <Footnote>{note}</Footnote>}
      {notes?.memory && (
        <Footnote tone={notes.overLimit ? 'warning' : undefined}>{notes.memory}</Footnote>
      )}
      {notes?.unused && <Footnote>{notes.unused}</Footnote>}
    </>
  );
}
