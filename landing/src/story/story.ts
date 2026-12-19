import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from 'three';
import { byId } from '../dom.js';
import type { Sound } from '../sound.js';
import { makeBoard } from './board.js';
import { makeCards } from './cards.js';
import { makeFilm } from './film.js';
import { makeMemory } from './memory.js';
import { makeNarration } from './narration.js';
import { makePage } from './page.js';
import { mix, playheadAt, TOTAL } from './timeline.js';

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

export type StoryParts = { copies: HTMLElement[]; words: HTMLElement[]; sound: Sound };

/** One 3D scene played by the scroll position: `track` is tall, `stage` sticks to the screen. */
export function playStory(renderer: WebGLRenderer, { copies, words, sound }: StoryParts) {
  const track = byId('track');
  const stage = byId('stage');
  track.style.height = `${TOTAL + 100}vh`;
  const { scene, camera } = makeScene();
  const cards = makeCards(scene, () => stage.classList.add('ready'));
  const acts = [
    makePage(copies),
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

  const progress = () => (scrollY - track.offsetTop) / (track.offsetHeight - innerHeight);
  const pointer = trackPointer();
  const tilt = { x: 0, y: 0 };
  let t = playheadAt(progress());

  renderer.setAnimationLoop((now) => {
    const target = playheadAt(progress());
    // Follow the scroll softly, but jump when the reader jumped.
    t = Math.abs(target - t) > 1.2 ? target : mix(t, target, 0.14);
    if (scrollY > track.offsetTop + track.offsetHeight) {
      if (!sound.film.paused) sound.film.pause();
      return;
    }
    tilt.x = mix(tilt.x, pointer.x, 0.06);
    tilt.y = mix(tilt.y, pointer.y, 0.06);
    camera.position.set(tilt.x * 0.7, -tilt.y * 0.4, DISTANCE);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    for (const act of acts) act.draw(t, now);
    renderer.render(scene, camera);
  });
}
