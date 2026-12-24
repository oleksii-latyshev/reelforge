import type { Job, Step } from '@/core/api';
import { formatMemory, formatSeconds } from '@/shared/helpers/format';

type StepWords = { readonly short: string; readonly doing: string };

const CRITIC: StepWords = { short: 'Critic', doing: 'Critiquing the script' };

const STEP_WORDS: Record<string, StepWords> = {
  script: { short: 'Script', doing: 'Writing the script' },
  agent: CRITIC,
  critic: CRITIC,
  review: { short: 'Review', doing: 'Passing the approved script on' },
  keyframes: { short: 'Keyframes', doing: 'Drawing keyframes' },
  'frame-critic': { short: 'Frame critic', doing: 'Looking at the keyframes' },
  depth: { short: 'Depth', doing: 'Estimating depth' },
  voice: { short: 'Voice', doing: 'Recording the voice-over' },
  subtitles: { short: 'Subtitles', doing: 'Timing subtitles' },
  motion: { short: 'Motion', doing: 'Animating scenes' },
  assemble: { short: 'Assemble', doing: 'Assembling the video' },
};

export function stepTitle(name: string): string {
  const [, type = name, number] = /^(.+)-(\d+)$/.exec(name) ?? [];
  const short = STEP_WORDS[type]?.short;
  if (!short) return name.charAt(0).toUpperCase() + name.slice(1);
  return number ? `${short} ${number}` : short;
}

export function describeJob(job: Job): string {
  switch (job.status) {
    case 'queued':
      return 'Waiting for the worker to start';
    case 'waiting':
      return 'The script waits for your review';
    case 'done':
      return job.video ? 'Your video is ready' : 'Finished. This workflow makes no video.';
    case 'failed': {
      const failed = job.steps.find((step) => step.status === 'failed');
      return failed ? `${stepTitle(failed.name)} step failed` : 'The job failed';
    }
    case 'running': {
      const running = job.steps.find((step) => step.status === 'running');
      if (!running) return 'Starting the next step';
      const doing = STEP_WORDS[running.name]?.doing ?? `Running ${stepTitle(running.name)}`;
      const scene = sceneText(running);
      return scene ? `${doing} · ${scene}` : doing;
    }
  }
}

export function stepFill(step: Step): number | null {
  switch (step.status) {
    case 'done':
    case 'skipped':
    case 'failed':
      return 1;
    case 'pending':
    case 'waiting':
      return 0;
    case 'running':
      return step.scenes_total ? step.scenes_done / step.scenes_total : null;
  }
}

export function stepDetail(step: Step): string {
  switch (step.status) {
    case 'pending':
      return 'Waiting';
    case 'waiting':
      return 'Needs your review';
    case 'skipped':
      return 'Skipped';
    case 'failed':
      return 'Failed';
    case 'running':
      return sceneText(step) ?? 'Running';
    case 'done':
      return [
        'Done',
        step.seconds === null ? null : formatSeconds(step.seconds),
        step.peak_memory_mb === null ? null : `${formatMemory(step.peak_memory_mb)} peak`,
      ]
        .filter((part) => part !== null)
        .join(' · ');
  }
}

export function failedStep(job: Job): Step | undefined {
  return job.steps.find((step) => step.status === 'failed');
}

export function sceneText(step: Step): string | null {
  if (!step.scenes_total) return null;
  const current = Math.min(step.scenes_done + 1, step.scenes_total);
  return `scene ${current} of ${step.scenes_total}`;
}
