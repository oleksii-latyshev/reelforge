import { Group, Mesh, PlaneGeometry, type Scene, Vector2, Vector4 } from 'three';
import { mix, step } from '@/shared/helpers/easing';
import type { SceneAct } from '../act';
import { loadTexture, pieceMaterial } from '../materials';

const EDITOR_PICTURE_WIDTH_PX = 2000;
const EDITOR_PICTURE_HEIGHT_PX = 1056;

type Rect = [x: number, y: number, width: number, height: number, radius: number];

const EDITOR_PICTURE_PIECES_PX: Rect[] = [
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

export function makeBoard(scene: Scene): SceneAct {
  const group = new Group();
  scene.add(group);
  const picture = { value: loadTexture('media/editor.jpg') };

  function cut([x, y, width, height, radius]: Rect, ghost = 0) {
    const size = new Vector2(width / EDITOR_PICTURE_WIDTH_PX, height / EDITOR_PICTURE_WIDTH_PX);
    const opacity = { value: 1 };
    const rect = new Vector4(
      x / EDITOR_PICTURE_WIDTH_PX,
      1 - (y + height) / EDITOR_PICTURE_HEIGHT_PX,
      width / EDITOR_PICTURE_WIDTH_PX,
      height / EDITOR_PICTURE_HEIGHT_PX,
    );
    const mesh = new Mesh(
      new PlaneGeometry(size.x, size.y),
      pieceMaterial({
        uMap: picture,
        uRect: { value: rect },
        uSize: { value: size },
        uOpacity: opacity,
        uRound: { value: radius / EDITOR_PICTURE_WIDTH_PX },
        uGhost: { value: ghost },
      }),
    );
    mesh.position.set(
      (x + width / 2) / EDITOR_PICTURE_WIDTH_PX - 0.5,
      (EDITOR_PICTURE_HEIGHT_PX / 2 - y - height / 2) / EDITOR_PICTURE_WIDTH_PX,
      ghost * 0.002,
    );
    group.add(mesh);
    return { mesh, opacity };
  }

  const base = cut([0, 0, EDITOR_PICTURE_WIDTH_PX, EDITOR_PICTURE_HEIGHT_PX, 22]);
  const slots = EDITOR_PICTURE_PIECES_PX.map((rect) => cut(rect, 1));
  const lifted = EDITOR_PICTURE_PIECES_PX.map((rect) => cut(rect));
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
