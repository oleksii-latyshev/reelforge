import type { JobStatus } from '.';

export function isFinal(status: JobStatus): boolean {
  return status === 'done' || status === 'failed' || status === 'waiting';
}
