import { Effect, Layer } from 'effect';
import { AtomRegistry, Reactivity } from 'effect/reactivity';
import { Api, type ApiRequest, type ApiResponse, ApiUnreachable, type Job } from '@/core/api';
import { JobEvents } from '@/core/job-events';
import { fakeSources } from '@/core/job-events/tests/fakes';
import { runtime } from '../model/runtime';
import { JobsService } from '../services/jobs-service';

export function aJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'abc',
    topic: 'Tides',
    status: 'queued',
    steps: [],
    scenes: [],
    video: null,
    ...overrides,
  };
}

export type Answer = Job | 'down' | { status: number; body: unknown };

function respond(answer: Answer): Effect.Effect<ApiResponse, ApiUnreachable> {
  if (answer === 'down') return Effect.fail(new ApiUnreachable({ status: null }));
  if ('body' in answer) {
    return Effect.succeed({ status: answer.status, text: JSON.stringify(answer.body) });
  }
  return Effect.succeed({ status: 200, text: JSON.stringify(answer) });
}

export function makeRegistry(answer: (request: ApiRequest) => Answer) {
  const requests: ApiRequest[] = [];
  const api = Layer.succeed(Api, {
    request: (request) =>
      Effect.suspend(() => {
        requests.push(request);
        return respond(answer(request));
      }),
  });
  const sources = fakeSources();
  const events = JobEvents.layer.pipe(Layer.provide(sources.layer));
  const registry = AtomRegistry.make({
    initialValues: [
      [
        runtime.layer,
        JobsService.layer.pipe(
          Layer.provideMerge(Layer.mergeAll(api, events)),
          Layer.provideMerge(Reactivity.layer),
        ),
      ],
    ],
  });
  return { registry, requests, sources };
}

export function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}
