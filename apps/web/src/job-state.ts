import type { Job, JobEvent, Step } from './api.js';

// By step type: a node's id, with a number when the workflow has several ("voice-2"). A step with
// any other id goes by that id.
const STEP_LABELS: Record<string, { short: string; doing: string }> = {
  script: { short: 'Script', doing: 'Writing the script' },
  agent: { short: 'Critic', doing: 'Critiquing the script' },
  review: { short: 'Review', doing: 'Passing the approved script on' },
  keyframes: { short: 'Keyframes', doing: 'Drawing keyframes' },
  depth: { short: 'Depth', doing: 'Estimating depth' },
  voice: { short: 'Voice', doing: 'Recording the voice-over' },
  subtitles: { short: 'Subtitles', doing: 'Timing subtitles' },
  motion: { short: 'Motion', doing: 'Animating scenes' },
  assemble: { short: 'Assemble', doing: 'Assembling the video' },
};

export function stepTitle(name: string): string {
  const [, type = name, number] = /^(.+)-(\d+)$/.exec(name) ?? [];
  const short = STEP_LABELS[type]?.short;
  if (!short) return name;
  return number ? `${short} ${number}` : short;
}

export function applyEvent(job: Job, event: JobEvent): Job {
  switch (event.type) {
    case 'step': {
      const known = job.steps.some((step) => step.name === event.step.name);
      const steps = known
        ? job.steps.map((step) => (step.name === event.step.name ? event.step : step))
        : [...job.steps, event.step];
      // A running step means the job runs, even if its own `job` event has not arrived yet.
      const status = event.step.status === 'running' ? 'running' : job.status;
      return { ...job, steps, status };
    }
    case 'scene': {
      const known = job.scenes.some((scene) => scene.number === event.scene.number);
      const scenes = known
        ? job.scenes.map((scene) => (scene.number === event.scene.number ? event.scene : scene))
        : [...job.scenes, event.scene].sort((a, b) => a.number - b.number);
      return { ...job, scenes };
    }
    case 'job':
      return { ...job, status: event.status, video: event.video };
  }
}

/** One line for the status region: what is happening now ("Drawing keyframes · scene 3 of 7"). */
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
      const doing = STEP_LABELS[running.name]?.doing ?? `Running ${stepTitle(running.name)}`;
      const scene = sceneText(running);
      return scene ? `${doing} · ${scene}` : doing;
    }
  }
}

/** Fill of a step's bar from 0 to 1, or null while a running step cannot tell how far it is. */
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

/** The detail under a step's name: status, then measured time and peak memory once known. */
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

export function formatSeconds(seconds: number): string {
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  const rest = whole % 60;
  const minutes = `${Math.floor(whole / 60)} min`;
  return rest === 0 ? minutes : `${minutes} ${rest} s`;
}

export function formatMemory(megabytes: number): string {
  return megabytes < 1024 ? `${Math.round(megabytes)} MB` : `${(megabytes / 1024).toFixed(1)} GB`;
}

/** "scene 3 of 7" for a running step that works scene by scene. */
export function sceneText(step: Step): string | null {
  if (!step.scenes_total) return null;
  const current = Math.min(step.scenes_done + 1, step.scenes_total);
  return `scene ${current} of ${step.scenes_total}`;
}
