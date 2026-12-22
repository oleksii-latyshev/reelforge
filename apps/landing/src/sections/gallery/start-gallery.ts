import { find, findAll } from '@/core/dom';
import { playQuietly, type SoundFocus } from '@/core/media';

function startReel(reel: HTMLElement, focus: SoundFocus) {
  const video = find<HTMLVideoElement>(reel, 'video');
  const takeSound = focus.join(() => video.pause());
  video.addEventListener('playing', () => video.toggleAttribute('data-seen', true), { once: true });
  for (const state of ['play', 'pause']) {
    video.addEventListener(state, () => video.toggleAttribute('data-playing', !video.paused));
  }
  reel.addEventListener('click', () => {
    if (!video.paused) {
      video.pause();
      return;
    }
    takeSound();
    playQuietly(video);
  });
}

export function startGallery(root: HTMLElement, focus: SoundFocus) {
  for (const reel of findAll(root, 'button')) startReel(reel, focus);
}
