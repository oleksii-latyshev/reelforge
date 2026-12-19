import {
  BoxGeometry,
  BufferGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { byId, setText } from '../dom.js';
import { duration, type Step, steps, toneOf } from '../recording.js';
import { FONT, labelTexture } from './materials.js';
import { type Act, span, step } from './timeline.js';

const GB = 3.1 / 16; // the Mac's 16 GB is 3.1 units high
const SIDE = 1.25;

function makeLabel(text: string, color: string, gigabytes: number): Sprite {
  const { texture, paint } = labelTexture(512, 96);
  paint((g, _, height) => {
    g.font = `600 56px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, 4, height / 2);
  });
  const label = new Sprite(
    new SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
  );
  label.center.set(0, 0.5);
  label.scale.set(0.96, 0.18, 1);
  label.position.set(SIDE * 0.76, gigabytes * GB, 0);
  return label;
}

function makeBlock(entry: Step) {
  const height = entry.peak * GB;
  const material = new MeshStandardMaterial({
    color: toneOf(entry),
    roughness: 0.55,
    transparent: true,
  });
  const mesh = new Mesh(new BoxGeometry(SIDE * 0.92, height, SIDE * 0.92), material);
  return { entry, mesh, material, rest: height / 2 + 0.02 };
}

/** The memory as a glass box. Each step's model drops in at its measured peak and leaves again. */
export function makeMemory(scene: Scene): Act {
  const group = new Group();
  scene.add(group);
  const box = new BoxGeometry(SIDE, 16 * GB, SIDE);
  const glass = new MeshBasicMaterial({ color: '#8FA3BF', transparent: true, depthWrite: false });
  const line = new LineBasicMaterial({ color: '#8A8A94', transparent: true });
  const red = new LineBasicMaterial({ color: '#D70015', transparent: true });
  const body = new Mesh(box, glass);
  body.renderOrder = 3;
  const edges = new LineSegments(new EdgesGeometry(box), line);
  body.position.y = 8 * GB;
  edges.position.y = 8 * GB;
  const h = SIDE / 2;
  const corners = [
    new Vector3(-h, 11 * GB, -h),
    new Vector3(h, 11 * GB, -h),
    new Vector3(h, 11 * GB, h),
    new Vector3(-h, 11 * GB, h),
  ];
  const limit = new LineLoop(new BufferGeometry().setFromPoints(corners), red);
  const labels = [makeLabel('16 GB', '#5A5A60', 15.7), makeLabel('11 GB limit', '#C40012', 11)];
  const blocks = steps.map(makeBlock);
  group.add(body, edges, limit, ...labels, ...blocks.map((block) => block.mesh));

  const amount = byId('gb');
  const name = byId('who');
  let drop = 2.4;

  return {
    layout({ half, tall }) {
      group.position.set(tall ? -0.12 : half * 0.44, tall ? -1.78 : -1.62, 0);
      group.scale.setScalar(tall ? 0.56 : 1);
      drop = tall ? 0.9 : 2.4;
    },
    draw(t) {
      const shown = step(t, 7.02, 7.12) * (1 - step(t, 7.92, 8));
      group.visible = shown > 0.01;
      if (!group.visible) return;
      group.rotation.set(0.2, 0.5 + (t - 7.5) * 0.5, 0);
      glass.opacity = 0.1 * shown;
      line.opacity = shown;
      red.opacity = shown;
      for (const label of labels) label.material.opacity = shown;

      const at = span(t, 7.12, 7.9) * steps.length;
      const current = Math.min(steps.length - 1, Math.floor(at));
      const leaves = current < steps.length - 1;
      const loaded = step(at - current, 0, 0.3) * (leaves ? 1 - step(at - current, 0.8, 1) : 1);
      blocks.forEach(({ entry, mesh, material, rest }, i) => {
        mesh.visible = i === current && at > 0;
        if (!mesh.visible) return;
        mesh.position.y = rest + (1 - loaded) * drop;
        material.opacity = shown * loaded;
        setText(amount, `${(entry.peak * loaded).toFixed(1)} GB`);
        setText(name, `${entry.name}, ${entry.model}: ${duration(entry.seconds)}`);
      });
    },
  };
}
