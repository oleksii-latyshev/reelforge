import { describe, expect, it } from 'bun:test';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import {
  createBatchAtom,
  currentJobAtom,
  noticeAtom,
  openJobAtom,
  rerunStepAtom,
} from '../model/atoms';
import { RECENT_JOBS } from '../model/recent-jobs';
import { runtime } from '../model/runtime';
import { type Answer, aJob, makeRegistry, settle } from './fakes';

async function opened(first: Answer, rest: Answer) {
  const world = makeRegistry(({ method }) => (method === 'GET' ? first : rest));
  world.registry.mount(currentJobAtom);
  world.registry.mount(noticeAtom);
  world.registry.mount(openJobAtom);
  world.registry.mount(rerunStepAtom);
  world.registry.set(openJobAtom, 'abc');
  await settle();
  function job() {
    const current = world.registry.get(currentJobAtom);
    return current.kind === 'job' ? current.job : null;
  }
  return { ...world, job, notice: () => world.registry.get(noticeAtom) };
}

describe('running a step again', () => {
  it('shows the queued job and follows it', async () => {
    const world = await opened(aJob({ status: 'done' }), aJob({ status: 'queued' }));

    world.registry.set(rerunStepAtom, { jobId: 'abc', step: 'voice' });
    await settle();

    expect(world.requests.at(-1)).toMatchObject({
      method: 'POST',
      path: '/api/jobs/abc/steps/voice/rerun',
    });
    expect(world.job()?.status).toBe('queued');
    expect(world.sources.latest().url).toBe('/api/jobs/abc/events');
  });

  it('keeps the job and says why it was refused', async () => {
    const world = await opened(aJob({ status: 'done' }), {
      status: 409,
      body: { code: 'job_still_running', message: 'The video is still being made.' },
    });

    world.registry.set(rerunStepAtom, { jobId: 'abc', step: 'voice' });
    await settle();

    expect(world.job()?.status).toBe('done');
    expect(world.notice()).toBe('The video is still being made.');
  });
});

describe('queuing several topics', () => {
  it('sends them together, stays on the form and reports how many', async () => {
    const summaries = ['Tides', 'Comets'].map((topic) => ({
      id: topic,
      topic,
      status: 'queued',
      video: null,
      created_at: '2026-01-01T00:00:00Z',
    }));
    const world = makeRegistry(() => ({ status: 201, body: summaries }));
    world.registry.mount(currentJobAtom);
    world.registry.mount(createBatchAtom);
    const counts: number[] = [];

    world.registry.set(createBatchAtom, {
      topics: ['Tides', 'Comets'],
      workflow: null,
      onQueued: (count) => counts.push(count),
    });
    await settle();

    expect(counts).toEqual([2]);
    expect(world.requests).toEqual([
      { method: 'POST', path: '/api/jobs/batch', body: { topics: ['Tides', 'Comets'] } },
    ]);
    expect(world.registry.get(currentJobAtom).kind).toBe('form');
  });

  it('loads the list of recent jobs again', async () => {
    const world = makeRegistry(() => ({ status: 201, body: [] }));
    let loads = 0;
    const listAtom = runtime
      .atom(Effect.sync(() => ++loads))
      .pipe(Atom.runtime.withReactivity([RECENT_JOBS]));
    world.registry.mount(listAtom);
    world.registry.mount(createBatchAtom);
    await settle();

    world.registry.set(createBatchAtom, { topics: ['Tides'], workflow: null, onQueued: () => {} });
    await settle();

    expect(loads).toBe(2);
  });

  it('shows the reason over the form, and drops it on the next try', async () => {
    let isDown = true;
    const world = makeRegistry(() => (isDown ? 'down' : { status: 201, body: [] }));
    world.registry.mount(currentJobAtom);
    world.registry.mount(noticeAtom);
    world.registry.mount(createBatchAtom);
    const request = { topics: ['Tides'], workflow: null, onQueued: () => {} };

    world.registry.set(createBatchAtom, request);
    await settle();
    expect(world.registry.get(noticeAtom)).toContain('not running');

    isDown = false;
    world.registry.set(createBatchAtom, request);
    await settle();
    expect(world.registry.get(noticeAtom)).toBeNull();
  });
});
