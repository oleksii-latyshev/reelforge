import { apiErrorMessage } from '@/core/api';
import type { JobFailure } from '../job-state';

const STREAM_LOST =
  'Lost the connection to the API. Check that it is running, then reload the page.';

export function jobErrorMessage(failure: JobFailure): string {
  return failure._tag === 'JobStreamLost' ? STREAM_LOST : apiErrorMessage(failure);
}
