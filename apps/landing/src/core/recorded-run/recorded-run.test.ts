import { expect, test } from 'bun:test';
import { spokenAt, steps, toneOf, voice } from './index';

test('no word is said before the voice starts', () => {
  expect(spokenAt(0)).toBe(0);
});

test('every word is said by the end of the narration', () => {
  expect(spokenAt(voice.seconds)).toBe(voice.words.length);
});

test('every recorded step has its own tone, not the fallback', () => {
  expect(steps.map(toneOf)).not.toContain('#5A5A60');
});
