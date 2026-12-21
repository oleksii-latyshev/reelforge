import type { ApiFailure } from '@/core/api';

export const API_NOT_RUNNING =
  'The Reelforge API is not running. Start it with bun run dev and try again.';

const NOT_UNDERSTOOD =
  'The API sent an answer this page does not understand. Update Reelforge and try again.';

export function savedErrorMessage(failure: ApiFailure): string {
  switch (failure._tag) {
    case 'ApiError':
      return failure.message;
    case 'ApiUnreachable':
      return API_NOT_RUNNING;
    case 'ApiDecodeError':
      return failure.status >= 400
        ? `The API answered with error ${failure.status}. Check its terminal output and try again.`
        : NOT_UNDERSTOOD;
  }
}
