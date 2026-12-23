import { describe, expect, it } from 'bun:test';
import type { Job, Scene, Step } from '@/core/api';
import { describeJob, stepDetail, stepFill } from '../step-words';
import { applyEvent } from '.';

const STEP_NAMES = ['script', 'keyframes', 'depth', 'voice', 'subtitles', 'motion', 'assemble'];

function step(overrides: Partial<Step> & Pick<Step, 'name'>): Step {
  return {
    status: 'pending',
    scenes_done: 0,
    scenes_total: null,
    seconds: null,
    peak_memory_mb: null,
    error: null,
    round: null,
    ...overrides,
  };
}

function job(overrides: Partial<Job> = {}): Job {
  return {
    id: 'abc',
    topic: 'Tides',
    status: 'queued',
    steps: STEP_NAMES.map((name) => step({ name })),
    scenes: [],
    video: null,
    ...overrides,
  };
}

function scene(number: number, overrides: Partial<Scene> = {}): Scene {
  return {
    number,
    narration: `Narration ${number}`,
    image_prompt: `Prompt ${number}`,
    keyframe: null,
    keyframe_version: null,
    ...overrides,
  };
}

describe('applyEvent', () => {
  it('adds a scene in order and replaces a known scene by its number', () => {
    const added = applyEvent(job({ scenes: [scene(1), scene(3)] }), {
      type: 'scene',
      scene: scene(2),
    });
    expect(added.scenes.map((s) => s.number)).toEqual([1, 2, 3]);

    const drawn = scene(2, { keyframe: 'keyframes/scene-02.png', keyframe_version: 5 });
    const replaced = applyEvent(added, { type: 'scene', scene: drawn });
    expect(replaced.scenes).toHaveLength(3);
    expect(replaced.scenes[1]).toEqual(drawn);
    expect(replaced.status).toBe('queued');
  });

  it('replaces the step with the same name and marks the job running', () => {
    const running = step({ name: 'script', status: 'running' });
    const next = applyEvent(job(), { type: 'step', step: running });
    expect(next.steps[0]).toEqual(running);
    expect(next.steps).toHaveLength(7);
    expect(next.status).toBe('running');
  });

  it('keeps the job status for steps that are not running', () => {
    const failed = step({ name: 'voice', status: 'failed', error: 'Kokoro failed.' });
    const next = applyEvent(job({ status: 'failed' }), { type: 'step', step: failed });
    expect(next.status).toBe('failed');
  });

  it('takes the final status and video from a job event', () => {
    const next = applyEvent(job({ status: 'running' }), {
      type: 'job',
      status: 'done',
      video: 'assemble/final.mp4',
    });
    expect(next).toMatchObject({ status: 'done', video: 'assemble/final.mp4' });
  });
});

describe('describeJob', () => {
  it('names the running step and the scene it works on', () => {
    const steps = STEP_NAMES.map((name) =>
      name === 'keyframes'
        ? step({ name, status: 'running', scenes_done: 2, scenes_total: 7 })
        : step({ name }),
    );
    expect(describeJob(job({ status: 'running', steps }))).toBe('Drawing keyframes · scene 3 of 7');
  });

  it('names a step without scenes on its own', () => {
    const steps = [step({ name: 'script', status: 'running' })];
    expect(describeJob(job({ status: 'running', steps }))).toBe('Writing the script');
  });

  it('names a step of another workflow by its node id', () => {
    const steps = [step({ name: 'second-take', status: 'running' })];
    expect(describeJob(job({ status: 'running', steps }))).toBe('Running Second-take');
    const voice = [step({ name: 'voice-2', status: 'running' })];
    expect(describeJob(job({ status: 'running', steps: voice }))).toBe('Running Voice 2');
    const failed = [step({ name: 'second-take', status: 'failed' })];
    expect(describeJob(job({ status: 'failed', steps: failed }))).toBe('Second-take step failed');
  });

  it.each(['agent', 'critic'])('calls the step %s the critic', (name) => {
    const running = [step({ name, status: 'running' })];
    expect(describeJob(job({ status: 'running', steps: running }))).toBe('Critiquing the script');
    const failed = [step({ name, status: 'failed' })];
    expect(describeJob(job({ status: 'failed', steps: failed }))).toBe('Critic step failed');
  });

  it('covers queued, finished and failed jobs', () => {
    expect(describeJob(job())).toBe('Waiting for the worker to start');
    expect(describeJob(job({ status: 'done', video: 'assemble/final.mp4' }))).toBe(
      'Your video is ready',
    );
    expect(describeJob(job({ status: 'done' }))).toMatch('makes no video');
    const steps = [step({ name: 'voice', status: 'failed' })];
    expect(describeJob(job({ status: 'failed', steps }))).toBe('Voice step failed');
  });

  it('says when the script waits for a review', () => {
    expect(describeJob(job({ status: 'waiting' }))).toBe('The script waits for your review');
    const review = step({ name: 'review', status: 'waiting' });
    expect([stepDetail(review), stepFill(review)]).toEqual(['Needs your review', 0]);
  });
});

describe('step display', () => {
  it('fills a running bar by finished scenes, or leaves it indeterminate', () => {
    expect(
      stepFill(step({ name: 'depth', status: 'running', scenes_done: 3, scenes_total: 6 })),
    ).toBe(0.5);
    expect(stepFill(step({ name: 'script', status: 'running' }))).toBeNull();
    expect(stepFill(step({ name: 'script' }))).toBe(0);
    expect(stepFill(step({ name: 'script', status: 'done' }))).toBe(1);
  });

  it('shows measured time and memory only once they exist', () => {
    expect(stepDetail(step({ name: 'script', status: 'done' }))).toBe('Done');
    expect(
      stepDetail(step({ name: 'keyframes', status: 'done', seconds: 412, peak_memory_mb: 10854 })),
    ).toBe('Done · 6 min 52 s · 10.6 GB peak');
  });
});
