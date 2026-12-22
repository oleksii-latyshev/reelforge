import { fileUrl, type Job } from '@/core/api';
import { Button } from '@/shared/ui/button';
import { ButtonLink } from '@/shared/ui/button-link';
import { Card } from '@/shared/ui/card';
import { CardTitle } from '@/shared/ui/card-title';

type Props = { job: Job; onNewVideo: () => void };

export function JobResult({ job, onNewVideo }: Props) {
  if (job.status !== 'done') return null;
  if (!job.video) {
    return (
      <Button shape="pill" onClick={onNewVideo}>
        New video
      </Button>
    );
  }
  const url = fileUrl(job.id, job.video);
  return (
    <Card aria-labelledby="result-title">
      <CardTitle id="result-title">Your video</CardTitle>
      {/* biome-ignore lint/a11y/useMediaCaption: the assemble step burns the subtitles into the video. */}
      <video
        className="rounded-list aspect-9/16 w-full max-w-90 justify-self-start bg-black"
        src={url}
        controls
        playsInline
        preload="metadata"
      />
      <div className="flex flex-wrap items-center gap-3">
        <ButtonLink tone="primary" size="lg" href={url} download={`reelforge-${job.id}.mp4`}>
          Download MP4
        </ButtonLink>
        <Button shape="pill" onClick={onNewVideo}>
          New video
        </Button>
      </div>
    </Card>
  );
}
