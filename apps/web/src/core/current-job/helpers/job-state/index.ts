import type { ApiFailure, Job } from '@/core/api';
import type { JobEvent, JobStreamFailure } from '@/core/job-events';

export type JobFailure = ApiFailure | JobStreamFailure;

export type CurrentJob =
  | { readonly kind: 'form'; readonly failure: JobFailure | null }
  | { readonly kind: 'loading' }
  | { readonly kind: 'job'; readonly job: Job; readonly failure: JobFailure | null };

export const NEW_VIDEO: CurrentJob = { kind: 'form', failure: null };

export function showing(job: Job): CurrentJob {
  return { kind: 'job', job, failure: null };
}

export function applyEvent(job: Job, event: JobEvent): Job {
  switch (event.type) {
    case 'step': {
      const known = job.steps.some((step) => step.name === event.step.name);
      const steps = known
        ? job.steps.map((step) => (step.name === event.step.name ? event.step : step))
        : [...job.steps, event.step];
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

function isOnScreen(state: CurrentJob, jobId: string) {
  return state.kind === 'job' && state.job.id === jobId;
}

export function applyJobEvent(state: CurrentJob, jobId: string, event: JobEvent): CurrentJob {
  if (state.kind !== 'job' || state.job.id !== jobId) return state;
  return showing(applyEvent(state.job, event));
}

export function replaceJob(state: CurrentJob, job: Job): CurrentJob {
  return isOnScreen(state, job.id) ? showing(job) : state;
}

export function noteFailure(state: CurrentJob, failure: JobFailure): CurrentJob {
  return state.kind === 'loading' ? state : { ...state, failure };
}

export function forgetFailure(state: CurrentJob): CurrentJob {
  return state.kind === 'loading' ? state : { ...state, failure: null };
}

export function noteJobFailure(state: CurrentJob, jobId: string, failure: JobFailure): CurrentJob {
  return isOnScreen(state, jobId) ? noteFailure(state, failure) : state;
}
