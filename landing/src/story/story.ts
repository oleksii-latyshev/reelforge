import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { byId } from '../dom.js';
import type { Sound } from '../sound.js';
import { makeBoard } from './board.js';
import { makeCards } from './cards.js';
import { makeFilm } from './film.js';
import { makeMemory } from './memory.js';
import { makeNarration } from './narration.js';
import { type Act, mix, playheadAt } from './timeline.js';

const DISTANCE = 2 / Math.tan((15 * Math.PI) / 180); // from here the view is 4 units high

function makeScene() {
  const scene = new Scene();
  const sun = new DirectionalLight('#FFF', 2.3);
  sun.position.set(-3, 5, 6);
  scene.add(new HemisphereLight('#FFF', '#C8C8D8', 2.6), sun);
  return { scene, camera: new PerspectiveCamera(30, 1, 0.1, 60) };
}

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

export type StoryParts = { page: Act; progress: () => number; sound: Sound };

/** One 3D scene played by the scroll position: `track` is tall, `stage` sticks to the screen. */
export function playStory({ page, progress, sound }: StoryParts) {
  const stage = byId('stage');
  const canvas = byId<HTMLCanvasElement>('world');
  const words = [...byId('words').querySelectorAll('span')];
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  const { scene, camera } = makeScene();
  let ready = false;
  const cards = makeCards(scene, () => {
    ready = true;
    stage.classList.add('ready');
  });
  const acts = [
    page,
    cards.act,
    makeNarration(scene, cards.lead, words, sound.voice),
    makeFilm(camera, sound.film, sound.silence),
    makeMemory(scene),
    makeBoard(scene),
  ];

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = stage;
    renderer.setPixelRatio(Math.min(devicePixelRatio, width < 780 ? 1.75 : 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    for (const act of acts) act.layout({ half: 2 * camera.aspect, tall: camera.aspect < 1 });
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  const pointer = trackPointer();
  const tilt = { x: 0, y: 0 };
  let t = playheadAt(progress());
  let began = 0;

  const draw = (now: number) => {
    // The scene stays at rest until it shows, exactly like the picture it replaces.
    if (!ready) began = now;
    const target = playheadAt(progress());
    // Follow the scroll softly, but jump when the reader jumped.
    t = Math.abs(target - t) > 1.2 ? target : mix(t, target, 0.14);
    tilt.x = mix(tilt.x, pointer.x, 0.06);
    tilt.y = mix(tilt.y, pointer.y, 0.06);
    camera.position.set(tilt.x * 0.7, -tilt.y * 0.4, DISTANCE);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    for (const act of acts) act.draw(t, now - began);
    renderer.render(scene, camera);
  };

  // Nothing is drawn while the story is off the screen.
  new IntersectionObserver(([entry]) => {
    renderer.setAnimationLoop(entry?.isIntersecting ? draw : null);
    if (!entry?.isIntersecting && !sound.film.paused) sound.film.pause();
  }).observe(byId('track'));
}
