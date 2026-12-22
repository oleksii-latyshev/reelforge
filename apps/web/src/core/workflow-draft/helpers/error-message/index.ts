import { Cause } from 'effect';
import { apiErrorMessage, isApiFailure } from '@/core/api';
import { ClipboardRefused } from '@/core/browser-files';
import { type DraftFailure, NoBuiltInWorkflow } from '../../errors';

export function draftErrorMessage(cause: Cause.Cause<DraftFailure>): string {
  const error = Cause.squash(cause);
  if (isApiFailure(error)) return apiErrorMessage(error);
  if (error instanceof NoBuiltInWorkflow) {
    return 'The API has no workflow template. Update it and try again.';
  }
  if (error instanceof ClipboardRefused) {
    return 'The browser did not allow copying. Export a file instead.';
  }
  return 'Something went wrong in the page. Reload it and try again.';
}
