import { Effect, Schema } from 'effect';
import type { ApiRequest, ApiResponse, ApiShape } from './api';
import { ApiDecodeError, ApiError, type ApiFailure } from './errors';
import { ApiErrorSchema } from './schemas/api-error';

function isSuccess({ status }: ApiResponse): boolean {
  return status >= 200 && status < 300;
}

function decodeText<A>(response: ApiResponse, schema: Schema.Decoder<A>) {
  return Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(response.text).pipe(
    Effect.mapError((cause) => new ApiDecodeError({ status: response.status, cause })),
  );
}

function failWithErrorBody(response: ApiResponse): Effect.Effect<never, ApiFailure> {
  return decodeText(response, ApiErrorSchema).pipe(
    Effect.flatMap((fields) => Effect.fail(new ApiError(fields))),
  );
}

export function requestJson<A>(
  api: ApiShape,
  request: ApiRequest,
  schema: Schema.Decoder<A>,
): Effect.Effect<A, ApiFailure> {
  return api
    .request(request)
    .pipe(
      Effect.flatMap((response) =>
        isSuccess(response) ? decodeText(response, schema) : failWithErrorBody(response),
      ),
    );
}

export function requestUnit(api: ApiShape, request: ApiRequest): Effect.Effect<void, ApiFailure> {
  return api
    .request(request)
    .pipe(
      Effect.flatMap((response) =>
        isSuccess(response) ? Effect.void : failWithErrorBody(response),
      ),
    );
}
