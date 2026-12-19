import { byId } from './dom.js';
import { duration, reels, steps, toneOf, voice } from './recording.js';

const make = (tag: string, text: string) => {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
};

/** The narration, one element per word, so the words can light up. */
export function fillWords(): HTMLElement[] {
  const words = voice.words.map((word) => make('span', word.text));
  byId('words').append(...words.flatMap((word) => [word, ' ']));
  return words;
}

/** Memory per step as a list: read by screen readers, shown when the 3D story is off. */
export function fillMemory() {
  for (const step of steps) {
    const bar = make('i', '');
    bar.style.width = `${(step.peak / 16) * 100}%`;
    bar.style.background = toneOf(step);
    const row = document.createElement('li');
    row.append(make('span', step.name), bar, make('span', `${step.peak.toFixed(1)} GB`));
    byId('bars').append(row);
  }
}

export function fillGallery(): HTMLVideoElement[] {
  return reels.map((reel) => {
    const video = document.createElement('video');
    video.src = `media/${reel.id}.mp4`;
    video.poster = `media/${reel.id}-1.jpg`;
    video.playsInline = true;
    video.preload = 'none';
    const button = document.createElement('button');
    button.className = 'reel';
    button.setAttribute('aria-label', `Play: ${reel.topic}`);
    const facts = `${Math.round(reel.length)} s long, made in ${duration(reel.total)}`;
    button.append(video, make('b', reel.topic), make('span', facts));
    byId('reels').append(button);
    return video;
  });
}
