import { describe, expect, it } from 'bun:test';
import { Effect, Layer } from 'effect';
import { Api, type ApiRequest } from '@/core/api';
import { JobsService } from '../services/jobs-service';
import { aJob } from './fakes';

function record(call: (jobs: JobsService['Service']) => Effect.Effect<unknown, unknown>) {
  const requests: ApiRequest[] = [];
  const api = Layer.succeed(Api, {
    request: (request) => {
      requests.push(request);
      return Effect.succeed({ status: 200, text: JSON.stringify(aJob()) });
    },
  });
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* call(yield* JobsService);
      return requests;
    }).pipe(Effect.provide(JobsService.layer.pipe(Layer.provide(api)))),
  );
}

describe('JobsService', () => {
  it('gets a job by its encoded id', async () => {
    const [request] = await record((jobs) => jobs.get('a b'));
    expect(request).toMatchObject({ method: 'GET', path: '/api/jobs/a%20b' });
  });

  it('asks for a new variant of a scene with no body', async () => {
    const [request] = await record((jobs) => jobs.regenerate('abc', 3));
    expect(request).toEqual({
      method: 'POST',
      path: '/api/jobs/abc/scenes/3/regenerate',
      body: undefined,
    });
  });
});
