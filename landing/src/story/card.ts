import { DataTexture, Group, Mesh, PlaneGeometry, type Scene, type Texture } from 'three';
import { scenes } from '../recording.js';
import { canvasTexture, cardMaterial, FONT, loadTexture, shadowMaterial } from './materials.js';
import type { Pose } from './timeline.js';

/** Fine enough for the depth map to bend it into a relief. */
export const makeSheet = (small: boolean) =>
  new PlaneGeometry(1, 16 / 9, small ? 90 : 144, small ? 160 : 256);
const shadowSheet = new PlaneGeometry(1.6, 16 / 9 + 0.6);
const blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;

/** The scene's narration as a printed page. */
function scriptPage(index: number): Texture {
  const { texture, paint } = canvasTexture(576, 1024);
  const scene = scenes[index];
  if (!scene) return blank;
  paint((g, width, height) => {
    g.fillStyle = '#FFF';
    g.fillRect(0, 0, width, height);
    g.fillStyle = '#5856D6';
    g.font = `600 38px ${FONT}`;
    g.fillText(`Scene ${index + 1}`, 52, 100);
    g.fillStyle = '#1D1D1F';
    g.font = `600 47px ${FONT}`;
    let line = '';
    let y = 190;
    for (const word of scene.text.split(' ')) {
      if (g.measureText(line + word).width > width - 100) {
        g.fillText(line, 52, y);
        y += 62;
        line = '';
      }
      line += `${word} `;
    }
    g.fillText(line, 52, y);
    g.fillStyle = '#6E6E73';
    g.font = `500 34px ${FONT}`;
    g.fillText(`${scene.seconds.toFixed(1)} s`, 52, height - 60);
  });
  return texture;
}

export type Card = ReturnType<typeof makeCard>;

/** A card shows a script page, a picture, or a relief made from the picture's depth map. */
export function makeCard(
  scene: Scene,
  sheet: PlaneGeometry,
  picture: string,
  { page, first = false }: { page?: number; first?: boolean },
) {
  const opacity = { value: 1 };
  const relief = { value: 0 };
  const uniforms = {
    uPicture: { value: loadTexture(`story/${picture}.webp`, first) },
    uDepth: { value: loadTexture(`story/${picture}-depth.webp`, first) },
    uScript: { value: page === undefined ? blank : scriptPage(page) },
    uPage: { value: 0 },
    uScan: { value: 0 },
    uRelief: relief,
    uOpacity: opacity,
  };
  const shadow = new Mesh(shadowSheet, shadowMaterial({ uOpacity: opacity }));
  shadow.position.set(0, -0.07, -0.12);
  const group = new Group();
  group.add(shadow, new Mesh(sheet, cardMaterial(uniforms)));
  scene.add(group);

  const put = (pose: Pose, sway = 0) => {
    group.visible = pose.opacity > 0.02;
    group.position.set(pose.x, pose.y, pose.z);
    group.rotation.set(pose.rx + sway * 0.25, pose.ry + sway, 0);
    group.scale.setScalar(pose.s);
    opacity.value = pose.opacity;
    relief.value = pose.relief;
  };
  return { group, put, page: uniforms.uPage, scan: uniforms.uScan };
}
