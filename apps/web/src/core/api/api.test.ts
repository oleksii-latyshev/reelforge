import { afterEach, describe, expect, it, mock } from 'bun:test';
import { Effect, Exit, Schema } from 'effect';
import { Api } from './api';
import { requestJson } from './request';
import { SavedWorkflowSummarySchema } from './schemas/saved-workflow';

const realFetch = globalThis.fetch;

function stubFetch(answer: () => Promise<Response>) {
  globalThis.fetch = mock(answer) as unknown as typeof fetch;
}

function run(status: number, body: string) {
  stubFetch(() => Promise.resolve(new Response(body, { status })));
  return Effect.runPromiseExit(
    Effect.gen(function* () {
      const api = yield* Api;
      return yield* requestJson(
        api,
        { method: 'GET', path: '/api/workflows' },
        Schema.Array(SavedWorkflowSummarySchema),
      );
    }).pipe(Effect.provide(Api.layer)),
  );
}

function failureTag(exit: Exit.Exit<unknown, { readonly _tag: string }>): string | null {
  if (!Exit.isFailure(exit)) return null;
  return exit.cause.reasons.find((reason) => reason._tag === 'Fail')?.error._tag ?? null;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('Api', () => {
  it('decodes a good answer', async () => {
    const exit = await run(200, JSON.stringify([{ id: 'a', name: 'Night', updated_at: 'now' }]));
    expect(Exit.isSuccess(exit)).toBe(true);
  });

  it('decodes an error body into ApiError', async () => {
    const exit = await run(409, JSON.stringify({ code: 'workflow_name_taken', message: 'Taken.' }));
    expect(failureTag(exit)).toBe('ApiError');
  });

  it('maps a network failure to ApiUnreachable', async () => {
    stubFetch(() => Promise.reject(new TypeError('failed')));
    const exit = await Effect.runPromiseExit(
      Effect.gen(function* () {
        const api = yield* Api;
        return yield* api.request({ method: 'GET', path: '/api/workflows' });
      }).pipe(Effect.provide(Api.layer)),
    );
    expect(failureTag(exit)).toBe('ApiUnreachable');
  });

  it('maps a gateway answer to ApiUnreachable', async () => {
    expect(failureTag(await run(502, ''))).toBe('ApiUnreachable');
  });

  it('turns an unreadable error body into ApiDecodeError', async () => {
    expect(failureTag(await run(500, 'oops'))).toBe('ApiDecodeError');
  });
});
