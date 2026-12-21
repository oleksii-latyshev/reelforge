import { fileUrl, type Job } from './api.js';
import { JobProblem } from './job-problem.js';
import { describeJob, stepDetail, stepFill, stepTitle } from './job-state.js';
import { SceneGrid } from './scene-grid.js';

type Props = {
  job: Job;
  notice: string | null;
  onRetry: () => void;
  onApprove: () => void;
  onRegenerate: (number: number, imagePrompt: string) => Promise<void>;
  onNewVideo: () => void;
};

export function JobView({ job, notice, onRetry, onApprove, onRegenerate, onNewVideo }: Props) {
  return (
    <>
      <section className="card" aria-labelledby="progress-title">
        <h2 id="progress-title" className="title">
          Progress
        </h2>
        <p className="callout" role="status">
          {describeJob(job)}
        </p>
        <ol className="steps">
          {job.steps.map((step) => {
            const fill = stepFill(step);
            return (
              <li key={step.name} className="step" data-status={step.status}>
                <span className="caption" id={`step-${step.name}`}>
                  {stepTitle(step.name)}
                </span>
                <progress
                  aria-labelledby={`step-${step.name}`}
                  aria-describedby={`step-${step.name}-detail`}
                  max={1}
                  {...(fill === null ? {} : { value: fill })}
                />
                <span className="caption secondary" id={`step-${step.name}-detail`}>
                  {stepDetail(step)}
                </span>
              </li>
            );
          })}
        </ol>
        <JobProblem
          job={job}
          notice={notice}
          onRetry={onRetry}
          onApprove={onApprove}
          onNewVideo={onNewVideo}
          scenesBelow
        />
      </section>

      {job.scenes.length > 0 && <SceneGrid job={job} onRegenerate={onRegenerate} />}

      {job.status === 'done' && !job.video && (
        <button className="button-secondary" type="button" onClick={onNewVideo}>
          New video
        </button>
      )}

      {job.status === 'done' && job.video && (
        <section className="card result" aria-labelledby="result-title">
          <h2 id="result-title" className="title">
            Your video
          </h2>
          {/* biome-ignore lint/a11y/useMediaCaption: the assemble step burns the subtitles into the video. */}
          <video
            className="reel"
            src={fileUrl(job.id, job.video)}
            controls
            playsInline
            preload="metadata"
          />
          <div className="actions">
            <a
              className="button-primary"
              href={fileUrl(job.id, job.video)}
              download={`reelforge-${job.id}.mp4`}
            >
              Download MP4
            </a>
            <button className="button-secondary" type="button" onClick={onNewVideo}>
              New video
            </button>
          </div>
        </section>
      )}
    </>
  );
}
