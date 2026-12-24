import { describe, expect, it } from 'bun:test';
import { Effect, Layer, Option } from 'effect';
import { AsyncResult, AtomRegistry, Reactivity } from 'effect/reactivity';
import { Api, type ApiRequest, type ApiResponse, ApiUnreachable } from '@/core/api';
import { recentVideosAtom } from '../model/atoms';
import { runtime } from '../model/runtime';
import { RecentVideosService } from '../services/recent-videos-service';

const summary = {
  id: 'abc',
  topic: 'Tides',
  status: 'queued',
  video: null,
  created_at: '2026-01-01T00:00:00Z',
};

function world(answer: (request: ApiRequest) => ApiResponse | 'down') {
  const requests: ApiRequest[] = [];
  const api = Layer.succeed(Api, {
    request: (request) =>
      Effect.suspend(() => {
        requests.push(request);
        const response = answer(request);
        return response === 'down'
          ? Effect.fail(new ApiUnreachable({ status: null }))
          : Effect.succeed(response);
      }),
  });
  const registry = AtomRegistry.make({
    initialValues: [
      [
        runtime.layer,
        RecentVideosService.layer.pipe(Layer.provide(api), Layer.provideMerge(Reactivity.layer)),
      ],
    ],
  });
  registry.mount(recentVideosAtom);
  function topics() {
    const list = Option.getOrNull(AsyncResult.value(registry.get(recentVideosAtom)));
    return list?.map(({ topic }) => topic) ?? null;
  }
  return { registry, requests, topics };
}

function listed(...topics: string[]): ApiResponse {
  return { status: 200, text: JSON.stringify(topics.map((topic) => ({ ...summary, topic }))) };
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

describe('the recent videos', () => {
  it('loads the twenty newest jobs when mounted', async () => {
    const { requests, topics } = world(() => listed('Tides'));
    await settle();
    expect(topics()).toEqual(['Tides']);
    expect(requests.map(({ path }) => path)).toEqual(['/api/jobs?limit=20']);
  });

  it('keeps the last list when a refresh fails', async () => {
    let isDown = false;
    const { registry, topics } = world(() => (isDown ? 'down' : listed('Tides')));
    await settle();

    isDown = true;
    registry.refresh(recentVideosAtom);
    await settle();

    expect(AsyncResult.isFailure(registry.get(recentVideosAtom))).toBe(true);
    expect(topics()).toEqual(['Tides']);
  });

  it('has no list when the first load fails', async () => {
    const { registry, topics } = world(() => 'down');
    await settle();
    expect(topics()).toBeNull();
    expect(AsyncResult.isFailure(registry.get(recentVideosAtom))).toBe(true);
  });
});
