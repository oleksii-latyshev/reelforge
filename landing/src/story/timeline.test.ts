import { describe, expect, it } from 'vitest';
import { CHAPTERS, keys, playheadAt, poseAt, progressAt } from './timeline.js';

describe('playhead', () => {
  it('runs from the first chapter to the end of the last and stays there', () => {
    expect(playheadAt(-1)).toBe(0);
    expect(playheadAt(0)).toBe(0);
    expect(playheadAt(1)).toBe(CHAPTERS.length);
    expect(playheadAt(2)).toBe(CHAPTERS.length);
  });

  it('undoes progressAt in every chapter', () => {
    CHAPTERS.forEach((_, chapter) => {
      expect(playheadAt(progressAt(chapter, 0.3))).toBeCloseTo(chapter + 0.3);
    });
  });
});

describe('poseAt', () => {
  const list = keys([
    [1, { x: 2, opacity: 0.5 }],
    [2, { x: 4 }],
  ]);

  it('holds the first pose before it and the last pose after it', () => {
    expect(poseAt(list, 0).x).toBe(2);
    expect(poseAt(list, 5).x).toBe(4);
  });

  it('moves the changed field and carries the others over', () => {
    expect(poseAt(list, 1.5)).toMatchObject({ x: 3, opacity: 0.5, s: 1 });
  });
});
