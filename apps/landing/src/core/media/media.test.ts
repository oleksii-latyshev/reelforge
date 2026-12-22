import { expect, test } from 'bun:test';
import { createSoundFocus } from './index';

test('a player that takes the sound silences every other one and keeps itself', () => {
  const focus = createSoundFocus();
  const silenced: string[] = [];
  const takeForVoice = focus.join(() => silenced.push('voice'));
  focus.join(() => silenced.push('film'));
  focus.join(() => silenced.push('reel'));

  takeForVoice();

  expect(silenced).toEqual(['film', 'reel']);
});

test('silencing all reaches every player', () => {
  const focus = createSoundFocus();
  const silenced: string[] = [];
  focus.join(() => silenced.push('voice'));
  focus.join(() => silenced.push('film'));

  focus.silenceAll();

  expect(silenced).toEqual(['voice', 'film']);
});
