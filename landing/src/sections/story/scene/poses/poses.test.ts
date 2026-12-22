import { describe, expect, test } from 'bun:test';
import { keys, poseAt } from './index';

describe('poseAt', () => {
  const list = keys([
    [1, { x: 2, opacity: 0.5 }],
    [2, { x: 4 }],
  ]);

  test('holds the first pose before it and the last pose after it', () => {
    expect(poseAt(list, 0).x).toBe(2);
    expect(poseAt(list, 5).x).toBe(4);
  });

  test('moves the changed field and carries the others over', () => {
    expect(poseAt(list, 1.5)).toMatchObject({ x: 3, opacity: 0.5, s: 1 });
  });
});
