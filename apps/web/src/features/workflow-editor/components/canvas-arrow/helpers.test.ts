import { describe, expect, it } from 'bun:test';
import { STEP_WIDTH } from '@/core/workflow-draft';
import { stackedPath } from './helpers';

const HALF = 36;
const below = { sourceX: STEP_WIDTH, sourceY: 0, targetX: 0, targetY: 160 };
const above = { ...below, sourceY: 160, targetY: 0 };

describe('stackedPath', () => {
  it('goes straight down to the step below', () => {
    expect(stackedPath(below, HALF, false)).toEqual(['M 30 36 L 30 124', 30, 80]);
  });

  it('brings a loop back up beside that arrow', () => {
    expect(stackedPath(above, HALF, true)).toEqual(['M 108 124 L 108 36', 108, 80]);
  });

  it('leaves steps side by side to the usual arrow', () => {
    expect(stackedPath({ ...below, targetX: 240 }, HALF, false)).toBeNull();
  });

  it('leaves steps that overlap to the usual arrow', () => {
    expect(stackedPath({ ...below, targetY: 40 }, HALF, false)).toBeNull();
  });
});
