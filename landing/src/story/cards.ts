import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type Scene } from 'three';
import { makeCard } from './card.js';
import { type Act, type Key, keys, type Pose, poseAt, span, step, type View } from './timeline.js';

/** Where the single card stands in the chapters about depth, motion and the final video. */
export const mainPlace = ({ half, tall }: View) =>
  tall ? { x: 0, y: -0.72, z: 0, s: 1.16 } : { x: half * 0.42, y: -0.14, z: 0, s: 1.64 };

/** The place of scene `i` while all six are on the table: an arc, or two rows on a phone. */
function tablePlace(i: number, { half, tall }: View): Partial<Pose> {
  if (tall) {
    const fit = Math.min(half / 0.92, 1.05);
    return {
      x: ((i % 3) - 1) * 0.6 * fit,
      y: 0.02 - Math.floor(i / 3) * 1.04,
      z: 0,
      rx: 0,
      ry: 0,
      s: 0.54 * fit,
    };
  }
  const fit = Math.min(1, half / 3.45);
  const angle = (i - 2.5) * 0.165;
  return {
    x: 6 * Math.sin(angle) * fit,
    y: -0.62,
    z: 6 * (1 - Math.cos(angle)),
    rx: -0.04,
    ry: -angle * 1.3,
    s: 0.94 * fit,
  };
}

/** The queue in which the six scenes line up before they become one video. */
function queuePlace(i: number, view: View) {
  const main = mainPlace(view);
  return {
    x: main.x + (view.tall ? 0.1 : 0.34) * i,
    y: main.y + 0.07 * i,
    z: -0.62 * i,
    rx: 0,
    ry: 0.5,
    s: main.s,
    opacity: 1,
    relief: 0,
  };
}

const merge = (i: number, view: View): [number, Partial<Pose>][] => [
  [6.32, queuePlace(i, view)],
  [6.5, { ...mainPlace(view), z: -0.012 * i, ry: 0 }],
  [6.93, {}],
  [7.03, { opacity: 0, z: 1 }],
];

/** Scene 1 leads the story: opening, script, picture, relief, shot, voice. */
function leadKeys(view: View): Key[] {
  const { half, tall } = view;
  const main = mainPlace(view);
  const table = tablePlace(0, view);
  const opening: Partial<Pose> = tall
    ? { x: -0.12, y: -0.78, ry: 0.34, s: 1.2, relief: 0.5 }
    : { x: half * 0.2, y: -0.12, z: 0.2, ry: 0.4, s: 1.62, relief: 0.5 };
  const talking = tall ? { x: 0, y: -0.5, s: 0.9 } : { x: half * 0.5, y: 0.3, s: 1.34 };
  return keys([
    [0, opening],
    [0.45, {}],
    [1.02, { x: 0, y: tall ? -0.8 : -0.62, ry: 0, s: tall ? 0.9 : 1, relief: 0 }],
    [1.42, {}],
    [1.6, table],
    [2.98, {}],
    [3.2, { ...main, rx: 0, ry: 0 }],
    [3.42, {}],
    [3.68, { ry: -0.78, rx: 0.1, relief: 0.8 }],
    [3.98, { ry: 0.46, rx: 0.04 }],
    [4.18, { ry: -0.24, rx: 0, relief: 0.6 }],
    [4.9, { ry: 0.24 }],
    [5.16, { ...talking, ry: -0.2, relief: 0.45 }],
    [5.9, { ry: 0.12 }],
    [6.2, queuePlace(0, view)],
    ...merge(0, view),
  ]);
}

function followKeys(i: number, view: View): Key[] {
  const table = tablePlace(i, view);
  const queue = queuePlace(i, view);
  return keys([
    [1.42, { ...table, x: 0, y: view.tall ? -0.8 : -0.62, z: -0.05 * i, ry: 0, opacity: 0 }],
    [1.46, { opacity: 1 }],
    [1.62 + i * 0.05, table],
    [2.98, {}],
    [3.2, { x: (table.x ?? 0) * 1.6, y: 0.4, z: -5, opacity: 0 }],
    [6.02, { ...queue, x: queue.x + 2.5, z: queue.z - 2, opacity: 0 }],
    [6.24, queue],
    ...merge(i, view),
  ]);
}

/** Other recorded videos, behind the lead in the opening only. */
function guestKeys(i: number, { half, tall }: View): Key[] {
  const place = tall
    ? { x: 0.42 + i * 0.36, y: -0.62 + i * 0.1, z: -0.9 - i * 0.95, s: 1.2 }
    : { x: half * 0.2 + 1.28 + i * 1.12, y: -0.02 + i * 0.08, z: -1 - i * 1.15, s: 1.62 };
  return keys([
    [0, { ...place, ry: 0.42, relief: 0.45 }],
    [0.4, {}],
    [0.95, { x: place.x + 5, z: place.z - 1, opacity: 0 }],
  ]);
}

/** Corners around the card while the camera moves. */
function viewfinder(scene: Scene) {
  const group = new Group();
  const white = new MeshBasicMaterial({ color: '#FFF', transparent: true });
  for (const [x, y] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const across = new Mesh(new BoxGeometry(0.16, 0.012, 0.012), white);
    const down = new Mesh(new BoxGeometry(0.012, 0.16, 0.012), white);
    across.position.set(x * 0.47, y * 0.91, 0.35);
    down.position.set(x * 0.55, y * 0.836, 0.35);
    group.add(across, down);
  }
  scene.add(group);
  return { group, white };
}

/** A half turn that swaps the card's face when it is edge-on, so the new face is never mirrored. */
const flip = (part: number) => ({
  turn: part * Math.PI - (part >= 0.5 ? Math.PI : 0),
  turned: part >= 0.5,
});

export function makeCards(scene: Scene, ready: () => void) {
  const others = ['honey-2', 'tardigrade-3', 'lightning-1'];
  // The scene may show only when the whole opening is loaded: a picture and a depth map per card.
  let waiting = 2 * (1 + others.length);
  const loaded = () => {
    waiting -= 1;
    if (waiting === 0) ready();
  };
  const lead = makeCard(scene, 'octopus-1', 0, loaded);
  const cards = [lead, ...[1, 2, 3, 4, 5].map((i) => makeCard(scene, `octopus-${i + 1}`, i))];
  const guests = others.map((id) => makeCard(scene, id, undefined, loaded));
  const finder = viewfinder(scene);
  let paths: Key[][] = [];
  let guestPaths: Key[][] = [];

  const act: Act = {
    layout(view) {
      paths = cards.map((_, i) => (i === 0 ? leadKeys(view) : followKeys(i, view)));
      guestPaths = guests.map((_, i) => guestKeys(i, view));
      const main = mainPlace(view);
      finder.group.position.set(main.x, main.y, 0);
      finder.group.scale.setScalar(main.s);
    },
    draw(t, now) {
      cards.forEach((card, i) => {
        const pose = poseAt(paths[i] ?? [], t);
        const toPage = i === 0 && t < 2; // the lead starts as a picture and turns into its page
        const { turn, turned } = toPage
          ? flip(step(t, 0.72, 1.02))
          : flip(step(t, 2.14 + i * 0.12, 2.32 + i * 0.12));
        const sway = i === 0 ? Math.sin(now / 1900) * 0.07 * (1 - step(t, 0.4, 1)) : 0;
        card.put({ ...pose, ry: pose.ry + turn }, sway);
        card.page.value = turned === toPage ? 1 : 0;
      });
      guests.forEach((card, i) => {
        card.put(poseAt(guestPaths[i] ?? [], t), Math.sin(now / 1900 + 1 + i) * 0.07);
      });
      lead.scan.value = span(t, 3.2, 3.42) + span(t, 3.72, 3.88);
      const shot = step(t, 4.1, 4.22) * (1 - step(t, 4.88, 4.98));
      finder.group.visible = shot > 0.01;
      finder.white.opacity = shot;
    },
  };
  return { act, lead };
}
