import { byId, playQuietly } from './dom.js';

export type Sound = ReturnType<typeof makeSound>;

/** The voice, the final video and the gallery: one thing is heard at a time. */
export function makeSound(gallery: HTMLVideoElement[]) {
  const film = byId<HTMLVideoElement>('film');
  const filmButton = byId('sound');
  const voiceButton = byId('listen');
  const voice = new Audio('media/octopus-voice.mp3');
  voice.preload = 'none';

  const silence = (except?: HTMLMediaElement) => {
    for (const media of [voice, ...gallery]) if (media !== except) media.pause();
    if (except === film) return;
    film.muted = true;
    filmButton.textContent = 'Play with sound';
  };

  voiceButton.addEventListener('click', () => {
    if (!voice.paused) {
      voice.pause();
      return;
    }
    silence(voice);
    voice.currentTime = 0;
    playQuietly(voice);
  });
  voice.addEventListener('play', () => {
    voiceButton.textContent = 'Stop';
  });
  voice.addEventListener('pause', () => {
    voiceButton.textContent = 'Listen to this scene';
  });

  filmButton.addEventListener('click', () => {
    if (!film.muted) {
      silence();
      return;
    }
    silence(film);
    film.muted = false;
    film.currentTime = 0;
    playQuietly(film);
    filmButton.textContent = 'Mute';
  });

  for (const video of gallery) {
    video.addEventListener('playing', () => video.classList.add('seen'), { once: true });
    for (const state of ['play', 'pause']) {
      video.addEventListener(state, () => video.classList.toggle('playing', !video.paused));
    }
    video.closest('button')?.addEventListener('click', () => {
      if (!video.paused) {
        video.pause();
        return;
      }
      silence(video);
      playQuietly(video);
    });
  }

  return { film, voice, filmButton, silence: () => silence() };
}
