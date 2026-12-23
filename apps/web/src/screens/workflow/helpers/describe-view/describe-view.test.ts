import { describe, expect, it } from 'bun:test';
import { describeView } from '.';

const builtIn = { job: null, isChanged: false, isVideo: true, isBuiltIn: true };

describe('describeView', () => {
  it('says what the workflow on screen is for', () => {
    expect(describeView(builtIn)).toBe('The steps every new video runs. Select one to change it.');
    expect(describeView({ ...builtIn, isBuiltIn: false })).toBe(
      'Press Run to make a new video with it.',
    );
    expect(describeView({ ...builtIn, isChanged: true })).toBe(
      'Changed. Press Run to make a new video with it.',
    );
    expect(describeView({ ...builtIn, isChanged: true, isVideo: false })).toContain(
      'makes no video',
    );
  });

  it('follows the job until the workflow is changed', () => {
    const job = {
      id: 'job-1',
      topic: 'Tides',
      status: 'queued' as const,
      steps: [],
      scenes: [],
      video: null,
    };
    expect(describeView({ ...builtIn, job })).toBe('Waiting for the worker to start');
    expect(describeView({ ...builtIn, job, isChanged: true })).toBe(
      'Changed. Press Run to make a new video with it.',
    );
  });

  it('says how to get back to a job that waits for the user', () => {
    const job = { id: 'job-1', topic: 'Tides', steps: [], scenes: [], video: null };
    const changed = { ...builtIn, isChanged: true };
    expect(describeView({ ...changed, job: { ...job, status: 'failed' } })).toBe(
      'Changed. Press Run to make a new video with it, or Discard changes to retry this one.',
    );
    expect(describeView({ ...changed, job: { ...job, status: 'waiting' } })).toBe(
      'Changed. Press Run to make a new video with it, or Discard changes to approve the script of this one.',
    );
  });
});
