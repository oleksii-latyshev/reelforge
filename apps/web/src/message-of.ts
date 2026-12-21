import { isApiFailure } from '@/core/api';
import { savedErrorMessage } from '@/features/saved-workflows';
import { ApiError } from './api.js';

/** The text to show for any error: the API's own line, or a generic one for a bug in the page. */
export function messageOf(error: unknown): string {
  if (isApiFailure(error)) return savedErrorMessage(error);
  return error instanceof ApiError
    ? error.message
    : 'Something went wrong in the page. Reload it and try again.';
}
