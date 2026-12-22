import { describe, expect, it } from 'bun:test';
import { Cause, Effect, Exit, Fiber, Layer, Stream } from 'effect';
import { type JobEvent, JobEvents } from '..';
import { CLOSED, fakeSources } from './fakes';

const step = {
  name: 'keyframes',
  status: 'running',
  scenes_done: 2,
  scenes_total: 7,
  seconds: null,
  peak_memory_mb: null,
  error: null,
  round: null,
};
const scene = {
  number: 2,
  narration: 'The moon pulls the sea.',
  image_prompt: 'a moon over the sea',
  keyframe: 'keyframes/scene-02.png',
  keyframe_version: 1735000000123,
};

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

async function follow() {
  const sources = fakeSources();
  const events: JobEvent[] = [];
  const fiber = Effect.runFork(
    Effect.gen(function* () {
      const jobEvents = yield* JobEvents;
      yield* jobEvents
        .follow('abc')
        .pipe(Stream.runForEach((event) => Effect.sync(() => events.push(event))));
    }).pipe(Effect.provide(JobEvents.layer.pipe(Layer.provide(sources.layer)))),
  );
  await tick();
  async function failureTag() {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    return Exit.isFailure(exit) ? Cause.squash(exit.cause) : null;
  }
  return { events, fiber, failureTag, source: sources.latest() };
}

describe('job events', () => {
  it('gives step, scene and job events in order', async () => {
    const { events, source } = await follow();
    expect(source.url).toBe('/api/jobs/abc/events');
    source.emit('step', step);
    source.emit('scene', scene);
    source.emit('job', { status: 'running', video: null });
    await tick();
    expect(events).toEqual([
      { type: 'step', step },
      { type: 'scene', scene },
      { type: 'job', status: 'running', video: null },
    ] as JobEvent[]);
    expect(source.readyState).not.toBe(CLOSED);
  });

  it('ends and closes the source on the final job event', async () => {
    const { events, source, failureTag } = await follow();
    source.emit('job', { status: 'done', video: 'assemble/final.mp4' });
    expect(await failureTag()).toBeNull();
    expect(events).toEqual([{ type: 'job', status: 'done', video: 'assemble/final.mp4' }]);
    expect(source.readyState).toBe(CLOSED);
  });

  it('stays silent while the browser reconnects', async () => {
    const { events, source } = await follow();
    source.reconnect();
    source.readyState = 1;
    source.emit('step', step);
    await tick();
    expect(events).toHaveLength(1);
  });

  it('fails with JobStreamLost when the browser gives up', async () => {
    const { source, failureTag } = await follow();
    source.giveUp();
    expect(await failureTag()).toMatchObject({ _tag: 'JobStreamLost', jobId: 'abc' });
  });

  it('fails with ApiDecodeError on malformed data and closes the source', async () => {
    const { source, failureTag } = await follow();
    source.emitText('step', '{');
    expect(await failureTag()).toMatchObject({ _tag: 'ApiDecodeError' });
    expect(source.readyState).toBe(CLOSED);
  });

  it('closes the source when interrupted', async () => {
    const { source, fiber } = await follow();
    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(source.readyState).toBe(CLOSED);
  });
});
