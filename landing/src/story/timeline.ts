import type { State } from './messages.js';

/**
 * The playhead `t`: its whole part is the chapter (0 opening … 8 editor), its fraction the place
 * inside the chapter.
 */
export const CHAPTERS = [90, 170, 190, 250, 140, 190, 190, 280, 170]; // scroll length in vh
export const TOTAL = CHAPTERS.reduce((sum, length) => sum + length, 0);
const LAST = CHAPTERS.length - 1;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const mix = (a: number, b: number, v: number) => a + (b - a) * v;
/** How far `t` is from `a` to `b`, 0 to 1. */
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** The same, eased at both ends. */
export const step = (t: number, a: number, b: number) => {
  const v = span(t, a, b);
  return v * v * (3 - 2 * v);
};

const startOf = (chapter: number) =>
  CHAPTERS.slice(0, chapter).reduce((sum, length) => sum + length, 0);

/** `progress` is the scrolled part of the whole story, 0 to 1. */
export function playheadAt(progress: number): number {
  const at = clamp(progress) * TOTAL;
  let chapter = LAST;
  while (chapter > 0 && at < startOf(chapter)) chapter--;
  return chapter + (at - startOf(chapter)) / (CHAPTERS[chapter] ?? 1);
}

export const progressAt = (chapter: number, part: number) =>
  (startOf(chapter) + part * (CHAPTERS[chapter] ?? 0)) / TOTAL;

/** Where a card is: position, rotation, size, opacity and height of its relief. */
export type Pose = {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  s: number;
  opacity: number;
  relief: number;
};
export type Key = { at: number; pose: Pose };

const REST: Pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, s: 1, opacity: 1, relief: 0 };

/** Each entry changes only the fields it names; the rest carry over from the entry before. */
export function keys(entries: [at: number, change: Partial<Pose>][]): Key[] {
  let pose = REST;
  return entries.map(([at, change]) => {
    pose = { ...pose, ...change };
    return { at, pose };
  });
}

export function poseAt(list: Key[], t: number): Pose {
  const next = list.findIndex((key) => t < key.at);
  const b = list.at(next)?.pose ?? REST;
  if (next <= 0) return b; // before the first key, or after the last one
  const from = list[next - 1];
  const to = list[next];
  if (!from || !to) return b;
  const a = from.pose;
  const v = step(t, from.at, to.at);
  return {
    x: mix(a.x, b.x, v),
    y: mix(a.y, b.y, v),
    z: mix(a.z, b.z, v),
    rx: mix(a.rx, b.rx, v),
    ry: mix(a.ry, b.ry, v),
    s: mix(a.s, b.s, v),
    opacity: mix(a.opacity, b.opacity, v),
    relief: mix(a.relief, b.relief, v),
  };
}

/** The size of the 3D view. It is always 4 units high; `half` is half its width. */
export type View = { half: number; tall: boolean };

/** Where the single card stands in the chapters about depth, motion and the final video. */
export const mainPlace = ({ half, tall }: View) =>
  tall ? { x: 0, y: -0.72, z: 0, s: 1.16 } : { x: half * 0.42, y: -0.14, z: 0, s: 1.64 };

/** The memory chapter: which step is in memory, and how far it is loaded, 0 to 1. */
export function memoryAt(t: number, count: number) {
  const at = span(t, 7.12, 7.9) * count;
  const current = Math.min(count - 1, Math.floor(at));
  const leaves = current < count - 1;
  const loaded = step(at - current, 0, 0.3) * (leaves ? 1 - step(at - current, 0.8, 1) : 1);
  return { current, loaded, started: at > 0 };
}

/** A part of the 3D scene: it places itself on resize and draws itself for a playhead. */
export type SceneAct = {
  layout: (view: View) => void;
  draw: (state: State, now: number) => void;
};
