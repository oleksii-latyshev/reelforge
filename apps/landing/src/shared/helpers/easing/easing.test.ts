import { describe, expect, test } from 'bun:test';
import { mix, span, step } from './index';

describe('easing', () => {
  test.each([
    [0, 0],
    [2, 0],
    [3, 0.5],
    [4, 1],
    [9, 1],
  ])('span of %d between 2 and 4 is %d', (t, expected) => {
    expect(span(t, 2, 4)).toBe(expected);
  });

  test('step eases both ends and agrees with span in the middle', () => {
    expect(step(3, 2, 4)).toBe(0.5);
    expect(step(2.5, 2, 4)).toBeLessThan(span(2.5, 2, 4));
    expect(step(3.5, 2, 4)).toBeGreaterThan(span(3.5, 2, 4));
  });

  test('mix goes from the first value to the second', () => {
    expect(mix(10, 20, 0)).toBe(10);
    expect(mix(10, 20, 0.25)).toBe(12.5);
    expect(mix(10, 20, 1)).toBe(20);
  });
});
