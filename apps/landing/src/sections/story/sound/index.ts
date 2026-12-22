import { find } from '@/core/dom';
import { playQuietly, type SoundFocus } from '@/core/media';

export function wireSound(root: HTMLElement, focus: SoundFocus) {
  const film = find<HTMLVideoElement>(root, '#film');
  const filmButton = find(root, '#sound');
  const voiceButton = find(root, '#listen');
  const audio = new Audio('media/octopus-voice.mp3');
  audio.preload = 'none';

  const takeForVoice = focus.join(() => audio.pause());
  const takeForFilm = focus.join(() => {
    film.muted = true;
    filmButton.textContent = 'Play with sound';
  });

  voiceButton.addEventListener('click', () => {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    takeForVoice();
    audio.currentTime = 0;
    playQuietly(audio);
  });
  audio.addEventListener('play', () => {
    voiceButton.textContent = 'Stop';
  });
  audio.addEventListener('pause', () => {
    voiceButton.textContent = 'Listen to this scene';
  });

  filmButton.addEventListener('click', () => {
    if (!film.muted) {
      focus.silenceAll();
      return;
    }
    takeForFilm();
    film.muted = false;
    film.currentTime = 0;
    playQuietly(film);
    filmButton.textContent = 'Mute';
  });

  return { film, filmButton, audio };
}
