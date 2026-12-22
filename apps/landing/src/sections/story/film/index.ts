import { setStyles } from '@/core/dom';
import { playQuietly } from '@/core/media';
import { step } from '@/shared/helpers/easing';
import { mainPlace, project, viewOf } from '../scene/camera';
import type { Size, State } from '../scene/messages';

function load(film: HTMLVideoElement) {
  if (film.poster) return;
  film.poster = 'media/octopus-1.jpg';
  film.preload = 'metadata';
}

export function drawFilm(
  film: HTMLVideoElement,
  { t, tilt }: State,
  size: Size,
  silence: () => void,
) {
  if (t > 5) load(film);
  const shown = step(t, 6.5, 6.56) * (1 - step(t, 6.88, 6.95));
  setStyles(film, { '--shown': String(shown) });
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
  setStyles(film, {
    '--width': `${width}px`,
    '--height': `${height}px`,
    '--radius': `${width * 0.06}px`,
    '--place': `translate(${at.left - width / 2}px, ${at.top - height / 2}px)`,
  });
  if (film.paused) playQuietly(film);
}
