import { useAtom } from '@effect/atom-react';
import { useId } from 'react';
import { rerunStepAtom } from '@/core/current-job';
import { Button } from '@/shared/ui/button';
import { Footnote } from '@/shared/ui/footnote';

type Props = { jobId: string; step: string; isLoop: boolean };

export function RerunStep({ jobId, step, isLoop }: Props) {
  const [rerun, run] = useAtom(rerunStepAtom);
  const noteId = useId();
  return (
    <div className="grid gap-2">
      <Button
        aria-describedby={noteId}
        aria-disabled={rerun.waiting}
        onClick={() => rerun.waiting || run({ jobId, step })}
      >
        Run again from here
      </Button>
      <Footnote id={noteId}>
        {isLoop
          ? 'Redoes the whole loop and everything after it, and replaces the video. The steps before the loop are kept.'
          : 'Redoes this step and everything after it, and replaces the video. The steps before it are kept.'}
      </Footnote>
    </div>
  );
}
