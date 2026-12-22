import { find, findAll, isPlain } from '@/core/dom';
import type { SoundFocus } from '@/core/media';
import { startPlayback } from './playback';
import { wireSound } from './sound';
import { progressAt } from './timeline';

export function startStory(track: HTMLElement, focus: SoundFocus) {
  const stage = find(track, '#stage');
  const opening = find(track, '[data-opening]');
  const copies = findAll(track, '[data-chapter]');
  const { film, filmButton, audio } = wireSound(track, focus);
  let stopPlayback: (() => void) | undefined;

  function showHow() {
    if (isPlain()) {
      copies[1]?.scrollIntoView();
      return;
    }
    scrollTo({ top: track.offsetTop + progressAt(1, 0.3) * (track.offsetHeight - innerHeight) });
  }
  for (const button of findAll(track, '[data-how]')) button.addEventListener('click', showHow);

  return {
    stage,
    showHow,
    isNight: () => stage.hasAttribute('data-night'),
    bottom: () => track.getBoundingClientRect().bottom,
    play(failed: () => void) {
      stopPlayback = startPlayback({ track, stage, copies, film, audio, focus }, failed);
    },
    showPlain() {
      stopPlayback?.();
      opening.remove();
      for (const element of [stage, ...copies, film]) element.removeAttribute('style');
      stage.removeAttribute('data-night');
      film.poster = 'media/octopus-1.jpg';
      film.controls = true;
      filmButton.hidden = true;
      copies[6]?.append(film);
    },
  };
}
