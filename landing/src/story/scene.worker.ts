import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { makeBoard } from './board.js';
import { cameraAt, FOV, viewOf } from './camera.js';
import { makeSheet } from './card.js';
import { makeCards } from './cards.js';
import { openingLoaded } from './materials.js';
import { makeMemory } from './memory.js';
import type { FromScene, Size, State, ToScene } from './messages.js';
import { makeNarration } from './narration.js';

// The 3D scene in its own thread: the page stays free while three.js starts, loads and draws.

const tell = (message: FromScene) => postMessage(message);

function makeScene() {
  const scene = new Scene();
  const sun = new DirectionalLight('#FFF', 2.3);
  sun.position.set(-3, 5, 6);
  scene.add(new HemisphereLight('#FFF', '#C8C8D8', 2.6), sun);
  return { scene, camera: new PerspectiveCamera(FOV, 1, 0.1, 60) };
}

function play(canvas: OffscreenCanvas, context: WebGL2RenderingContext, first: Size) {
  const renderer = new WebGLRenderer({ canvas, context });
  const { scene, camera } = makeScene();
  const cards = makeCards(scene, makeSheet(first.width < 780));
  const acts = [cards.act, makeNarration(scene, cards.lead), makeMemory(scene), makeBoard(scene)];
  let state: State = { t: 0, tilt: { x: 0, y: 0 }, second: 0 };
  let active = true;
  let loaded = false;
  let began = 0;

  const resize = (size: Size) => {
    renderer.setPixelRatio(size.ratio);
    renderer.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
    for (const act of acts) act.layout(viewOf(size));
  };
  const draw = (now: number) => {
    began ||= now; // the scene starts at rest, exactly like the picture it replaces
    camera.position.set(...cameraAt(state.tilt));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    for (const act of acts) act.draw(state, now - began);
    renderer.render(scene, camera);
  };
  const run = () => renderer.setAnimationLoop(active && loaded ? draw : null);

  resize(first);
  openingLoaded().then(
    () => {
      loaded = true;
      draw(performance.now());
      run();
      tell('ready');
    },
    (error: unknown) => {
      console.warn('The opening did not load', error);
      tell('failed');
    },
  );

  return (message: ToScene) => {
    if (message.type === 'state') state = message.state;
    if (message.type === 'size') resize(message.size);
    if (message.type === 'active') {
      active = message.active;
      run();
    }
  };
}

let receive: ((message: ToScene) => void) | undefined;
addEventListener('message', ({ data }: MessageEvent<ToScene>) => {
  if (data.type !== 'start') {
    receive?.(data);
    return;
  }
  // Asked for here, because three.js reports a machine without WebGL as an error.
  const context = data.canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (context) receive = play(data.canvas, context, data.size);
  else tell('failed');
});
