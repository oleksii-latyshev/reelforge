import { byId } from '../dom.js';
import { voice } from '../recording.js';
import type { Sound } from '../sound.js';
import { makeFilm } from './film.js';
import type { FromScene, Size, State, ToScene } from './messages.js';
import { makePage } from './page.js';
import { mix, playheadAt, span } from './timeline.js';

/** The pointer tilts the view a little; touch does not. */
function trackPointer() {
  const pointer = { x: 0, y: 0 };
  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse') return;
      pointer.x = event.clientX / innerWidth - 0.5;
      pointer.y = event.clientY / innerHeight - 0.5;
    },
    { passive: true },
  );
  return pointer;
}

/** Near enough to its target to stop there, so a still page has nothing to redraw. */
const follow = (value: number, target: number, speed: number) =>
  Math.abs(target - value) < 0.0005 ? target : mix(value, target, speed);

/**
 * The story played by the scroll position: `track` is tall, `stage` sticks to the screen. The page
 * owns the playhead, the text, the sound and the video; a worker draws the 3D scene for it.
 */
export function playStory(copies: HTMLElement[], sound: Sound, failed: () => void) {
  const track = byId('track');
  const stage = byId('stage');
  const drawPage = makePage(copies);
  const drawFilm = makeFilm(sound);
  const { voice: audio, film } = sound;

  const measure = (): Size => {
    const { clientWidth: width, clientHeight: height } = stage;
    return { width, height, ratio: Math.min(devicePixelRatio, width < 780 ? 1.75 : 2) };
  };
  let size = measure();
  const playhead = () =>
    playheadAt((scrollY - track.offsetTop) / (track.offsetHeight - innerHeight));
  const pointer = trackPointer();
  let state: State = { t: playhead(), tilt: { x: 0, y: 0 }, second: 0 };
  drawPage(state);

  const worker = new Worker(new URL('./scene.worker.ts', import.meta.url), { type: 'module' });
  const send = (message: ToScene) => worker.postMessage(message);
  const canvas = byId<HTMLCanvasElement>('world').transferControlToOffscreen();
  worker.postMessage({ type: 'start', canvas, size } satisfies ToScene, [canvas]);
  send({ type: 'state', state });

  const next = (): State => {
    const target = playhead();
    // Follow the scroll softly, but jump when the reader jumped.
    const t = Math.abs(target - state.t) > 1.2 ? target : follow(state.t, target, 0.14);
    const tilt = {
      x: follow(state.tilt.x, pointer.x, 0.06),
      y: follow(state.tilt.y, pointer.y, 0.06),
    };
    if ((t < 4.95 || t > 6) && !audio.paused) audio.pause();
    const second = audio.paused ? span(t, 5.2, 5.84) * voice.seconds : audio.currentTime;
    return { t, tilt, second };
  };
  const same = (a: State, b: State) =>
    a.t === b.t && a.second === b.second && a.tilt.x === b.tilt.x && a.tilt.y === b.tilt.y;

  let frame = 0;
  const tick = () => {
    frame = requestAnimationFrame(tick);
    const now = next();
    if (same(now, state)) return;
    state = now;
    drawPage(state);
    drawFilm(state, size);
    send({ type: 'state', state });
  };

  const resizing = new ResizeObserver(() => {
    size = measure();
    send({ type: 'size', size });
    drawFilm(state, size);
  });
  resizing.observe(stage);
  // Nothing is drawn while the story is off the screen.
  const watching = new IntersectionObserver(([entry]) => {
    const active = entry?.isIntersecting ?? false;
    cancelAnimationFrame(frame);
    if (active) tick();
    else if (!film.paused) film.pause();
    send({ type: 'active', active });
  });
  watching.observe(track);

  const stop = () => {
    cancelAnimationFrame(frame);
    resizing.disconnect();
    watching.disconnect();
    worker.terminate();
    failed();
  };
  worker.addEventListener('error', stop);
  worker.addEventListener('message', ({ data }: MessageEvent<FromScene>) => {
    if (data === 'ready') stage.classList.add('ready');
    else stop();
  });
}
