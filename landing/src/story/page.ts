import { byId, setText } from '../dom.js';
import { duration, spokenAt, steps, topic } from '../recording.js';
import type { State } from './messages.js';
import { memoryAt, mix, span, step } from './timeline.js';

const GROUND: [at: number, rgb: [number, number, number]][] = [
  [0.8, [255, 255, 255]],
  [1.05, [240, 240, 243]],
  [2.94, [240, 240, 243]],
  [3.08, [11, 11, 13]],
  [6.96, [11, 11, 13]],
  [7.06, [245, 245, 247]],
  [7.94, [245, 245, 247]],
  [8.06, [223, 225, 232]],
];

function groundAt(t: number): string {
  const next = GROUND.findIndex(([at]) => t < at);
  const [to, b] = GROUND.at(next) ?? [0, [255, 255, 255]];
  const [from, a] = GROUND[next - 1] ?? [to - 1, b];
  const v = span(t, from, to);
  return `rgb(${a.map((channel, i) => Math.round(mix(channel, b[i] ?? channel, v))).join()})`;
}

/** Everything over the scene that is text, and the ground colour under it. */
export function makePage(copies: HTMLElement[]) {
  const stage = byId('stage');
  const typed = byId('typed');
  const opening = byId('opening');
  const words = [...byId('words').querySelectorAll('span')];
  const amount = byId('gb');
  const name = byId('who');
  const last = copies.length - 1;

  const drawCopy = (copy: HTMLElement, chapter: number, t: number) => {
    const first = chapter === 0;
    const come = first ? 1 : step(t, chapter + 0.03, chapter + 0.13);
    const go = first ? step(t, 0.5, 0.85) : step(t, chapter + 0.86, chapter + 0.96);
    const shown = come * (chapter === last ? 1 : 1 - go);
    copy.style.opacity = String(shown);
    copy.style.visibility = shown > 0.01 ? 'visible' : 'hidden';
    const below = t - chapter < 0.5 && !first;
    copy.style.transform = `translateY(${(1 - shown) * (below ? 24 : -24)}px)`;
  };

  const drawMemory = (t: number) => {
    const { current, loaded } = memoryAt(t, steps.length);
    const entry = steps[current];
    if (!entry) return;
    setText(amount, `${(entry.peak * loaded).toFixed(1)} GB`);
    setText(name, `${entry.name}, ${entry.model}: ${duration(entry.seconds)}`);
  };

  return ({ t, second }: State) => {
    stage.style.background = groundAt(t);
    stage.classList.toggle('dark', t > 3.03 && t < 6.99);
    opening.style.opacity = String(1 - step(t, 0.45, 0.8));
    copies.forEach((copy, chapter) => {
      drawCopy(copy, chapter, t);
    });
    setText(typed, topic.slice(0, Math.round(topic.length * span(t, 1.08, 1.36))));
    const spoken = spokenAt(second);
    words.forEach((word, i) => {
      word.classList.toggle('on', i < spoken);
    });
    drawMemory(t);
  };
}
