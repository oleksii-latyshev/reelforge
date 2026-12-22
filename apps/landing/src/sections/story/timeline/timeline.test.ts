import { describe, expect, test } from 'bun:test';
import { CHAPTERS_VH, memoryAt, playheadAt, progressAt } from './index';

describe('playhead', () => {
  test('runs from the first chapter to the end of the last and stays there', () => {
    expect(playheadAt(-1)).toBe(0);
    expect(playheadAt(0)).toBe(0);
    expect(playheadAt(1)).toBe(CHAPTERS_VH.length);
    expect(playheadAt(2)).toBe(CHAPTERS_VH.length);
  });

  test('undoes progressAt in every chapter', () => {
    CHAPTERS_VH.forEach((_, chapter) => {
      expect(playheadAt(progressAt(chapter, 0.3))).toBeCloseTo(chapter + 0.3);
    });
  });
});

describe('memory', () => {
  test('holds nothing before the memory chapter', () => {
    expect(memoryAt(7, 7)).toEqual({ current: 0, loaded: 0, started: false });
  });

  test('keeps the last step loaded at the end', () => {
    expect(memoryAt(8, 7)).toEqual({ current: 6, loaded: 1, started: true });
  });
});
