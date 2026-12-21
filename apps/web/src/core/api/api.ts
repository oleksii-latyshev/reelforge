import { Context, Effect, Layer } from 'effect';
import { ApiUnreachable } from './errors';

export type ApiRequest = {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  readonly path: string;
  readonly body?: unknown;
};

export type ApiResponse = { readonly status: number; readonly text: string };

export type ApiShape = {
  readonly request: (request: ApiRequest) => Effect.Effect<ApiResponse, ApiUnreachable>;
};

const GATEWAY_FAILURES = [502, 503, 504];

function fetchResponse({ method, path, body }: ApiRequest) {
  return Effect.tryPromise({
    try: (signal) =>
      fetch(path, {
        method,
        signal,
        ...(body === undefined
          ? {}
          : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      }),
    catch: () => new ApiUnreachable({ status: null }),
  });
}

function readResponse(response: Response) {
  if (GATEWAY_FAILURES.includes(response.status)) {
    return Effect.fail(new ApiUnreachable({ status: response.status }));
  }
  return Effect.tryPromise({
    try: () => response.text(),
    catch: () => new ApiUnreachable({ status: response.status }),
  }).pipe(Effect.map((text): ApiResponse => ({ status: response.status, text })));
}

export class Api extends Context.Service<Api, ApiShape>()('core/api/Api') {
  static readonly layer = Layer.succeed(Api, {
    request: (request) => fetchResponse(request).pipe(Effect.flatMap(readResponse)),
  });
}
