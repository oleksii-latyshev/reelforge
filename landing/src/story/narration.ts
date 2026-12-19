import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
} from 'three';
import { voice } from '../recording.js';
import type { Card } from './card.js';
import { FONT, labelTexture } from './materials.js';
import { type Act, span, step } from './timeline.js';

const PLAYED = new Color('#FF5C93');
const AHEAD = new Color('#4A4A52');
const WORDS_PER_CAPTION = 3;

/** The caption on the card, in the style of the finished video. */
function captionOn(card: Card) {
  const { texture, paint } = labelTexture(1024, 200);
  const sheet = new Mesh(
    new PlaneGeometry(0.8, 0.156),
    new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false }),
  );
  sheet.position.set(0, -0.3, 0.62);
  sheet.renderOrder = 5;
  card.group.add(sheet);
  let shown = '';
  const write = (text: string) => {
    if (text === shown) return;
    shown = text;
    paint((g, width, height) => {
      g.clearRect(0, 0, width, height);
      g.font = `800 92px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 18;
      g.strokeText(text, width / 2, height / 2);
      g.fillStyle = '#FFF';
      g.fillText(text, width / 2, height / 2);
    });
  };
  return { sheet, write };
}

/** The voice as a row of bars, played by the scroll or by the recording itself. */
export function makeNarration(
  scene: Scene,
  lead: Card,
  words: HTMLElement[],
  audio: HTMLAudioElement,
): Act {
  const count = voice.peaks.length;
  const group = new Group();
  const material = new MeshBasicMaterial({ transparent: true });
  const bars = new InstancedMesh(new BoxGeometry(1, 1, 0.05), material, count);
  bars.frustumCulled = false;
  group.add(bars);
  scene.add(group);
  const slot = new Object3D();
  const caption = captionOn(lead);

  const drawBars = (talk: number, played: number) => {
    voice.peaks.forEach((peak, i) => {
      const at = i / count;
      slot.position.x = ((i + 0.5) / count) * 2 - 1;
      slot.scale.set(
        1.15 / count,
        Math.max(0.03, peak * 0.95) * step(talk, at * 0.6, at * 0.6 + 0.4),
        1,
      );
      slot.updateMatrix();
      bars.setMatrixAt(i, slot.matrix);
      bars.setColorAt(i, at < played ? PLAYED : AHEAD);
    });
    bars.instanceMatrix.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
    material.opacity = talk;
  };

  const drawWords = (second: number) => {
    const spoken = second > 0 ? voice.words.filter((word) => second >= word.start).length : 0;
    words.forEach((word, i) => {
      word.classList.toggle('on', i < spoken);
    });
    const first = Math.floor((spoken - 1) / WORDS_PER_CAPTION) * WORDS_PER_CAPTION;
    const line = spoken ? voice.words.slice(first, first + WORDS_PER_CAPTION) : [];
    caption.write(line.map((word) => word.text).join(' '));
  };

  return {
    layout({ half, tall }) {
      group.position.set(0, tall ? -1.66 : -1.42, 0.5);
      group.scale.set(half * 0.95, tall ? 0.5 : 0.8, 1);
    },
    draw(t) {
      const talk = step(t, 5.04, 5.2) * (1 - step(t, 5.88, 5.98));
      group.visible = talk > 0.01;
      caption.sheet.visible = talk > 0.4;
      if ((t < 4.95 || t > 6) && !audio.paused) audio.pause();
      if (!group.visible) return;
      const second = audio.paused ? span(t, 5.2, 5.84) * voice.seconds : audio.currentTime;
      drawBars(talk, second / voice.seconds);
      drawWords(second);
    },
  };
}
