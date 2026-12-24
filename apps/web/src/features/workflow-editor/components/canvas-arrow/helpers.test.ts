import { describe, expect, it } from 'bun:test';
import { STEP_WIDTH } from '@/core/workflow-draft';
import { labelSpot, stackedPath } from './helpers';

const HALF = 36;
const below = { sourceX: STEP_WIDTH, sourceY: 0, targetX: 0, targetY: 160 };
const above = { ...below, sourceY: 160, targetY: 0 };

describe('stackedPath', () => {
  it('goes straight down to the step below', () => {
    expect(stackedPath(below, HALF, false)).toEqual(['M 32 36 L 32 124', 32, 80]);
  });

  it('brings a loop back up beside that arrow', () => {
    expect(stackedPath(above, HALF, true)).toEqual(['M 122 124 L 122 36', 122, 80]);
  });

  it('leaves steps side by side to the usual arrow', () => {
    expect(stackedPath({ ...below, targetX: 240 }, HALF, false)).toBeNull();
  });

  it('leaves steps that overlap to the usual arrow', () => {
    expect(stackedPath({ ...below, targetY: 40 }, HALF, false)).toBeNull();
  });
});

describe('labelSpot', () => {
  it('lifts the label above a level arrow', () => {
    const level = { sourceX: 176, sourceY: 36, targetX: 240, targetY: 36 };
    expect(labelSpot(level, 208, 36)).toEqual({ place: 'above', x: 208, y: 25 });
  });

  it('puts the label on an arrow that climbs or falls', () => {
    expect(labelSpot(below, 32, 80)).toEqual({ place: 'across', x: 32, y: 80 });
  });
});
