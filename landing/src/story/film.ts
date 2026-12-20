import { type Camera, Vector3 } from 'three';
import { byId, playQuietly } from '../dom.js';
import { mainPlace } from './cards.js';
import { type Act, step } from './timeline.js';

/** The finished video: an ordinary <video> laid exactly over the merged cards. */
export function makeFilm(camera: Camera, film: HTMLVideoElement, silence: () => void): Act {
  const stage = byId('stage');
  let place = { x: 0, y: 0, s: 1 };
  const load = () => {
    if (film.poster) return;
    film.poster = 'media/octopus-1.jpg';
    film.preload = 'metadata';
  };
  return {
    layout(view) {
      place = mainPlace(view);
    },
    draw(t) {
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
      const at = new Vector3(place.x, place.y, 0).project(camera);
      const width = (place.s * stage.clientHeight) / 4;
      const height = (width * 16) / 9;
      const left = ((at.x + 1) / 2) * stage.clientWidth - width / 2;
      const top = ((1 - at.y) / 2) * stage.clientHeight - height / 2;
      film.style.width = `${width}px`;
      film.style.height = `${height}px`;
      film.style.borderRadius = `${width * 0.06}px`;
      film.style.transform = `translate(${left}px, ${top}px)`;
      if (film.paused) playQuietly(film);
    },
  };
}
