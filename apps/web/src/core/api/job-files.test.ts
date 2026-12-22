import { describe, expect, it } from 'bun:test';
import { fileUrl, keyframeUrl } from './job-files';

const scene = {
  number: 2,
  narration: 'The moon pulls the sea.',
  image_prompt: 'a moon over the sea',
  keyframe: 'keyframes/scene-02.png',
  keyframe_version: 1735000000123,
};

describe('fileUrl', () => {
  it('builds file URLs under the job', () => {
    expect(fileUrl('abc', 'assemble/final.mp4')).toBe('/api/jobs/abc/files/assemble/final.mp4');
  });
});

describe('keyframeUrl', () => {
  it('appends the version so a redrawn keyframe is fetched again', () => {
    expect(keyframeUrl('abc', scene)).toBe(
      '/api/jobs/abc/files/keyframes/scene-02.png?v=1735000000123',
    );
  });

  it('is null until the keyframe is drawn', () => {
    expect(keyframeUrl('abc', { ...scene, keyframe: null, keyframe_version: null })).toBeNull();
  });
});
