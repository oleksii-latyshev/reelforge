import { Group, Mesh, PlaneGeometry, type Scene, Vector2, Vector4 } from 'three';
import { loadTexture, pieceMaterial } from './materials.js';
import { mix, type SceneAct, step } from './timeline.js';

const WIDTH = 2000;
const HEIGHT = 1056;

type Rect = [x: number, y: number, width: number, height: number, radius: number];

// Steps and notes on media/editor.jpg, in its pixels. Measure them again when the picture changes.
const PIECES: Rect[] = [
  [115, 393, 150, 70, 35],
  [305, 328, 209, 70, 16],
  [305, 458, 209, 70, 16],
  [554, 393, 149, 70, 16],
  [743, 218, 210, 71, 16],
  [743, 328, 210, 70, 16],
  [993, 218, 209, 70, 16],
  [1242, 218, 209, 70, 16],
  [743, 478, 210, 70, 16],
  [993, 478, 209, 70, 16],
  [743, 588, 210, 70, 16],
  [1491, 393, 210, 70, 16],
  [1741, 283, 209, 70, 16],
  [1741, 393, 209, 70, 16],
  [1741, 503, 209, 70, 16],
  [305, 568, 299, 154, 14],
  [743, 728, 300, 154, 14],
];

/** The design of the workflow editor: its steps float above the board, then settle into place. */
export function makeBoard(scene: Scene): SceneAct {
  const group = new Group();
  scene.add(group);
  const picture = { value: loadTexture('media/editor.jpg') };

  const cut = ([x, y, width, height, radius]: Rect, ghost = 0) => {
    const size = new Vector2(width / WIDTH, height / WIDTH);
    const opacity = { value: 1 };
    const rect = new Vector4(x / WIDTH, 1 - (y + height) / HEIGHT, width / WIDTH, height / HEIGHT);
    const mesh = new Mesh(
      new PlaneGeometry(size.x, size.y),
      pieceMaterial({
        uMap: picture,
        uRect: { value: rect },
        uSize: { value: size },
        uOpacity: opacity,
        uRound: { value: radius / WIDTH },
        uGhost: { value: ghost },
      }),
    );
    mesh.position.set(
      (x + width / 2) / WIDTH - 0.5,
      (HEIGHT / 2 - y - height / 2) / WIDTH,
      ghost * 0.002,
    );
    group.add(mesh);
    return { mesh, opacity };
  };

  const base = cut([0, 0, WIDTH, HEIGHT, 22]);
  const slots = PIECES.map((rect) => cut(rect, 1));
  const lifted = PIECES.map((rect) => cut(rect));
  let y = 0;

  return {
    layout({ half, tall }) {
      group.scale.setScalar(tall ? half * 1.86 : Math.min(half * 1.5, 4.75));
      y = tall ? -0.45 : -0.62;
    },
    draw({ t }, now) {
      const shown = step(t, 7.98, 8.2);
      group.visible = shown > 0.01;
      if (!group.visible) return;
      const settled = step(t, 8.42, 8.85);
      group.position.set(0, y - (1 - shown) * 2, mix(-0.6, 0, settled));
      group.rotation.set(mix(-0.82, -0.04, settled), 0, mix(0.3, 0, settled));
      const lift = mix(0.15 * step(t, 8.08, 8.34), 0.004, settled);
      base.opacity.value = shown;
      lifted.forEach(({ mesh, opacity }, i) => {
        mesh.position.z = 0.004 + lift * (0.75 + 0.25 * Math.sin(now / 900 + i));
        opacity.value = shown;
      });
      for (const { mesh, opacity } of slots) {
        mesh.visible = settled < 0.98;
        opacity.value = shown * (1 - settled);
      }
    },
  };
}
