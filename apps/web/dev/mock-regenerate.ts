// Dev-only rules of the mock's regenerate endpoint, from docs/architecture/overview.md.

import type { Job } from '../src/api.js';

const MAX_IMAGE_PROMPT = 1000;

/** Why the request is refused, or null when the scene can be regenerated. */
export function refusal(
  job: Job,
  number: number,
  given: unknown,
  prompt: string | null,
): { status: number; detail: string } | null {
  if (given !== undefined && given !== null && !prompt) {
    return {
      status: 422,
      detail: 'The image prompt is empty. Enter a prompt, or leave it out to draw a new variant.',
    };
  }
  if (prompt && prompt.length > MAX_IMAGE_PROMPT) {
    return {
      status: 422,
      detail: `The image prompt is longer than ${MAX_IMAGE_PROMPT} characters. Shorten it and try again.`,
    };
  }
  if (job.status !== 'done' && job.status !== 'failed') {
    return {
      status: 409,
      detail: 'The video is still being made. Wait until it finishes, then try again.',
    };
  }
  if (job.scenes.length === 0) {
    return {
      status: 409,
      detail: 'This job has no script yet, so there is no scene to regenerate. Press Retry.',
    };
  }
  if (number < 1 || number > job.scenes.length) {
    return {
      status: 404,
      detail: `This scene does not exist; the job has scenes 1 to ${job.scenes.length}.`,
    };
  }
  return null;
}
