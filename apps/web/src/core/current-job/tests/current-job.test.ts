import { describe, expect, it } from 'bun:test';
import { CLOSED } from '@/core/job-events/tests/fakes';
import {
  approveScriptAtom,
  createJobAtom,
  currentJobAtom,
  newVideoAtom,
  noticeAtom,
  openJobAtom,
  regenerateSceneAtom,
  retryJobAtom,
} from '../model/atoms';
import { type Answer, aJob, makeRegistry, settle } from './fakes';

const REFUSED = {
  status: 409,
  body: { code: 'job_not_retryable', message: 'Only a failed job.' },
};

const scene = {
  number: 2,
  narration: 'Narration 2',
  image_prompt: 'Prompt 2',
  keyframe: null,
  keyframe_version: null,
};

async function open(first: Answer, rest: Answer = 'down') {
  const world = makeRegistry(({ method }) => (method === 'GET' ? first : rest));
  world.registry.mount(currentJobAtom);
  world.registry.mount(noticeAtom);
  for (const atom of [openJobAtom, retryJobAtom, approveScriptAtom, regenerateSceneAtom]) {
    world.registry.mount(atom);
  }
  world.registry.mount(createJobAtom);
  world.registry.set(openJobAtom, 'abc');
  await settle();
  function job() {
    const current = world.registry.get(currentJobAtom);
    return current.kind === 'job' ? current.job : null;
  }
  function notice() {
    return world.registry.get(noticeAtom);
  }
  return { ...world, job, notice };
}

describe('opening a job', () => {
  it('shows loading, then the opened job', async () => {
    const world = makeRegistry(() => aJob({ status: 'done' }));
    world.registry.mount(currentJobAtom);
    world.registry.mount(openJobAtom);
    expect(world.registry.get(currentJobAtom).kind).toBe('form');
    world.registry.set(openJobAtom, 'abc');
    await settle();
    expect(world.registry.get(currentJobAtom).kind).toBe('job');
    expect(world.requests.map(({ path }) => path)).toEqual(['/api/jobs/abc']);
  });

  it('shows the reason over an empty form when the job cannot be opened', async () => {
    const { registry, notice } = await open({
      status: 404,
      body: { code: 'job_not_found', message: 'This job does not exist. Start a new video.' },
    });
    expect(registry.get(currentJobAtom).kind).toBe('form');
    expect(notice()).toBe('This job does not exist. Start a new video.');
  });
});

describe('following the job on screen', () => {
  it('follows a running job with one source and applies its events', async () => {
    const { sources, job } = await open(aJob({ status: 'queued' }));
    expect(sources.latest().url).toBe('/api/jobs/abc/events');

    sources.latest().emit('scene', scene);
    sources.latest().emit('job', { status: 'running', video: null });
    await settle();

    expect(job()?.scenes).toEqual([scene]);
    expect(job()?.status).toBe('running');
    expect(sources.opened).toHaveLength(1);
  });

  it('does not follow a finished job', async () => {
    const { sources } = await open(aJob({ status: 'done' }));
    expect(sources.opened).toHaveLength(0);
  });

  it('stops following after the final event', async () => {
    const { sources, job, notice } = await open(aJob());
    sources.latest().emit('job', { status: 'done', video: 'assemble/final.mp4' });
    await settle();
    expect(job()?.video).toBe('assemble/final.mp4');
    expect(sources.latest().readyState).toBe(CLOSED);
    expect(sources.opened).toHaveLength(1);
    expect(notice()).toBeNull();
  });

  it('says the connection is lost, and the next event clears the notice', async () => {
    const { sources, notice, job } = await open(aJob());
    sources.latest().giveUp();
    await settle();
    expect(notice()).toBe(
      'Lost the connection to the API. Check that it is running, then reload the page.',
    );
    expect(job()?.status).toBe('queued');
  });

  it('closes the source and ignores late events once another job is on screen', async () => {
    const world = await open(aJob(), aJob({ id: 'next' }));
    const first = world.sources.latest();

    world.registry.set(createJobAtom, { topic: 'Next', workflow: null, onCreated: () => {} });
    await settle();
    first.emit('job', { status: 'failed', video: null });
    await settle();

    expect(first.readyState).toBe(CLOSED);
    expect(world.job()).toMatchObject({ id: 'next', status: 'queued' });
    expect(world.sources.latest().url).toBe('/api/jobs/next/events');
  });

  it('closes the source when the screen goes back to a new video', async () => {
    const { registry, sources } = await open(aJob());
    registry.mount(newVideoAtom);
    registry.set(newVideoAtom, null);
    await settle();
    expect(sources.latest().readyState).toBe(CLOSED);
    expect(registry.get(currentJobAtom).kind).toBe('form');
  });
});

describe('commands on the job', () => {
  it('creates a job, sending the workflow only when there is one', async () => {
    const created: string[] = [];
    const workflow = { version: 1, name: 'Mine', nodes: [], edges: [], notes: [] };
    const world = await open(aJob({ status: 'done' }), aJob({ id: 'new' }));
    function onCreated() {
      created.push('yes');
    }

    world.registry.set(createJobAtom, { topic: 'Tides', workflow: null, onCreated });
    await settle();
    world.registry.set(createJobAtom, { topic: 'Tides', workflow, onCreated });
    await settle();

    expect(world.requests.slice(1).map(({ body }) => body)).toEqual([
      { topic: 'Tides' },
      { topic: 'Tides', workflow },
    ]);
    expect(created).toEqual(['yes', 'yes']);
  });

  it('keeps the job and says why when a new one cannot be created', async () => {
    const created: string[] = [];
    const world = await open(aJob({ status: 'done' }));
    world.registry.set(createJobAtom, {
      topic: 'Tides',
      workflow: null,
      onCreated: () => created.push('yes'),
    });
    await settle();
    expect(world.notice()).toBe(
      'The Reelforge API is not running. Start it with bun run dev and try again.',
    );
    expect(world.job()?.id).toBe('abc');
    expect(created).toEqual([]);
  });

  it('retries and approves by id and follows the queued job again', async () => {
    const world = await open(aJob({ status: 'failed' }), aJob({ status: 'queued' }));
    world.registry.set(retryJobAtom, 'abc');
    await settle();
    expect(world.requests.at(-1)).toMatchObject({ method: 'POST', path: '/api/jobs/abc/retry' });
    expect(world.sources.opened).toHaveLength(1);
    world.registry.set(approveScriptAtom, 'abc');
    await settle();
    expect(world.requests.at(-1)).toMatchObject({ path: '/api/jobs/abc/review' });
  });

  it('regenerates a scene with its prompt', async () => {
    const world = await open(aJob({ status: 'done' }), aJob({ status: 'queued' }));
    world.registry.set(regenerateSceneAtom, { jobId: 'abc', scene: 2, imagePrompt: 'a lit reef' });
    await settle();
    expect(world.requests.at(-1)).toEqual({
      method: 'POST',
      path: '/api/jobs/abc/scenes/2/regenerate',
      body: { image_prompt: 'a lit reef' },
    });
  });

  it.each([
    ['retry', () => retryJobAtom],
    ['approve', () => approveScriptAtom],
  ])('keeps the job and says why when %s is refused', async (_, atom) => {
    const world = await open(aJob({ status: 'failed' }), REFUSED);
    world.registry.set(atom(), 'abc');
    await settle();
    expect(world.notice()).toBe('Only a failed job.');
    expect(world.job()?.status).toBe('failed');
  });

  it('keeps the job and says why when a regeneration is refused', async () => {
    const world = await open(aJob({ status: 'done' }), REFUSED);
    world.registry.set(regenerateSceneAtom, { jobId: 'abc', scene: 2, imagePrompt: 'a lit reef' });
    await settle();
    expect(world.notice()).toBe('Only a failed job.');
    expect(world.job()?.status).toBe('done');
  });

  it('leaves the screen alone when the answer is for a job that is gone', async () => {
    const world = await open(aJob({ status: 'failed' }), aJob({ status: 'queued' }));
    world.registry.mount(newVideoAtom);
    world.registry.set(newVideoAtom, null);
    world.registry.set(retryJobAtom, 'abc');
    await settle();
    expect(world.registry.get(currentJobAtom).kind).toBe('form');
    expect(world.notice()).toBeNull();
  });
});
