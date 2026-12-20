import { playQuietly } from '../dom.js';
import type { Sound } from '../sound.js';
import { project, viewOf } from './camera.js';
import type { Size, State } from './messages.js';
import { mainPlace, step } from './timeline.js';

/** The finished video: an ordinary <video> laid exactly over the merged cards. */
export function makeFilm({ film, silence }: Sound) {
  const load = () => {
    if (film.poster) return;
    film.poster = 'media/octopus-1.jpg';
    film.preload = 'metadata';
  };
  return ({ t, tilt }: State, size: Size) => {
    if (t > 5) load();
    const shown = step(t, 6.5, 6.56) * (1 - step(t, 6.88, 6.95));
    film.style.opacity = String(shown);
    if (shown <= 0.01) {
      if (!film.paused) {
        film.pause();
        silence();
      }
      return;
    }
    const place = mainPlace(viewOf(size));
    const at = project(place.x, place.y, tilt, size);
    const width = (place.s * size.height) / 4;
    const height = (width * 16) / 9;
    film.style.width = `${width}px`;
    film.style.height = `${height}px`;
    film.style.borderRadius = `${width * 0.06}px`;
    film.style.transform = `translate(${at.left - width / 2}px, ${at.top - height / 2}px)`;
    if (film.paused) playQuietly(film);
  };
}
