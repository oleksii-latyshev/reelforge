import { expect, test } from 'bun:test';
import { storyCapability } from './index';

test.each([
  [false, true, 'live'],
  [false, false, 'no-webgl'],
  [true, true, 'reduced-motion'],
  [true, false, 'reduced-motion'],
] as const)(
  'reduced motion %s, drawing off the main thread %s gives %s',
  (reducedMotion, drawsOffTheMainThread, capability) => {
    expect(storyCapability({ reducedMotion, drawsOffTheMainThread })).toBe(capability);
  },
);
