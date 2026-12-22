import { find } from '@/core/dom';
import type { SoundFocus } from '@/core/media';
import { voice } from '@/core/recorded-run';
import { mix, span } from '@/shared/helpers/easing';
import { drawFilm } from '../film';
import { makePage } from '../page';
import type { FromScene, Size, State, ToScene } from '../scene/messages';
import { playheadAt } from '../timeline';

export type Stage = {
  track: HTMLElement;
  stage: HTMLElement;
  copies: HTMLElement[];
  film: HTMLVideoElement;
  audio: HTMLAudioElement;
  focus: SoundFocus;
};

function trackPointer() {
  const pointer = { x: 0, y: 0 };
  window.addEventListener(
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

function follow(value: number, target: number, speed: number) {
  return Math.abs(target - value) < 0.0005 ? target : mix(value, target, speed);
}

function same(a: State, b: State) {
  return a.t === b.t && a.second === b.second && a.tilt.x === b.tilt.x && a.tilt.y === b.tilt.y;
}

function measure(stage: HTMLElement): Size {
  const { clientWidth: width, clientHeight: height } = stage;
  return { width, height, ratio: Math.min(devicePixelRatio, width < 780 ? 1.75 : 2) };
}

function startScene(canvas: HTMLCanvasElement, size: Size) {
  const worker = new Worker(new URL('../scene/scene.worker.ts', import.meta.url), {
    type: 'module',
  });
  const offscreen = canvas.transferControlToOffscreen();
  worker.postMessage({ type: 'start', canvas: offscreen, size } satisfies ToScene, [offscreen]);
  return { worker, send: (message: ToScene) => worker.postMessage(message) };
}

export function startPlayback(
  { track, stage, copies, film, audio, focus }: Stage,
  failed: () => void,
) {
  const drawPage = makePage(track, copies);
  const pointer = trackPointer();
  let size = measure(stage);

  function playhead() {
    return playheadAt((scrollY - track.offsetTop) / (track.offsetHeight - innerHeight));
  }

  let state: State = { t: playhead(), tilt: { x: 0, y: 0 }, second: 0 };
  drawPage(state);
  const { worker, send } = startScene(find<HTMLCanvasElement>(track, 'canvas'), size);
  send({ type: 'state', state });

  function next(): State {
    const target = playhead();
    const jumped = Math.abs(target - state.t) > 1.2;
    const t = jumped ? target : follow(state.t, target, 0.14);
    const tilt = {
      x: follow(state.tilt.x, pointer.x, 0.06),
      y: follow(state.tilt.y, pointer.y, 0.06),
    };
    if ((t < 4.95 || t > 6) && !audio.paused) audio.pause();
    const second = audio.paused ? span(t, 5.2, 5.84) * voice.seconds : audio.currentTime;
    return { t, tilt, second };
  }

  let frame = 0;
  function tick() {
    frame = requestAnimationFrame(tick);
    const now = next();
    if (same(now, state)) return;
    state = now;
    drawPage(state);
    drawFilm(film, state, size, focus.silenceAll);
    send({ type: 'state', state });
  }

  const resizing = new ResizeObserver(() => {
    size = measure(stage);
    send({ type: 'size', size });
    drawFilm(film, state, size, focus.silenceAll);
  });
  resizing.observe(stage);
  const watching = new IntersectionObserver(([entry]) => {
    const active = entry?.isIntersecting ?? false;
    cancelAnimationFrame(frame);
    if (active) tick();
    else if (!film.paused) film.pause();
    send({ type: 'active', active });
  });
  watching.observe(track);

  worker.addEventListener('error', failed);
  worker.addEventListener('message', ({ data }: MessageEvent<FromScene>) => {
    if (data !== 'ready') {
      failed();
      return;
    }
    stage.toggleAttribute('data-ready', true);
  });

  return function stop() {
    cancelAnimationFrame(frame);
    resizing.disconnect();
    watching.disconnect();
    worker.terminate();
  };
}
