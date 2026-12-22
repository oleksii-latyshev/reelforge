import { expect, test } from 'bun:test';
import { duration } from './index';

test.each([
  [14.3, '14 s'],
  [59.4, '59 s'],
  [60, '1 min 0 s'],
  [620.3, '10 min 20 s'],
])('%d seconds reads as %s', (seconds, text) => {
  expect(duration(seconds)).toBe(text);
});
