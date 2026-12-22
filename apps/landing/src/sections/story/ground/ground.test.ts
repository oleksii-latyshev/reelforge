import { expect, test } from 'bun:test';
import { groundAt, isNight } from './index';

test.each([
  [0, 'rgb(255,255,255)'],
  [2, 'rgb(240,240,243)'],
  [5, 'rgb(11,11,13)'],
  [7.5, 'rgb(245,245,247)'],
  [9, 'rgb(223,225,232)'],
])('at %d the ground is %s', (t, colour) => {
  expect(groundAt(t)).toBe(colour);
});

test('the ground changes gradually between two chapters', () => {
  expect(groundAt(3.01)).toBe('rgb(126,126,128)');
});

test('the night lasts from the depth chapter to the finished video', () => {
  expect([2.9, 3.5, 6.5, 7.05].map(isNight)).toEqual([false, true, true, false]);
});
