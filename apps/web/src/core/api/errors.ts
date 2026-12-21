import { Data, Schema } from 'effect';
import { API_ERROR_FIELDS } from './schemas/api-error';

export class ApiError extends Schema.TaggedError<ApiError>()('ApiError', API_ERROR_FIELDS) {}

export class ApiDecodeError extends Data.TaggedError('ApiDecodeError')<{
  readonly status: number;
  readonly cause: unknown;
}> {}

export class ApiUnreachable extends Data.TaggedError('ApiUnreachable')<{
  readonly status: number | null;
}> {}

export type ApiFailure = ApiError | ApiDecodeError | ApiUnreachable;

export function isApiFailure(value: unknown): value is ApiFailure {
  return (
    value instanceof ApiError || value instanceof ApiDecodeError || value instanceof ApiUnreachable
  );
}
