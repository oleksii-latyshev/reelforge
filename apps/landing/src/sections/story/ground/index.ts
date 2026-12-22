import { mix, span } from '@/shared/helpers/easing';

type Rgb = [number, number, number];

const GROUND: [at: number, rgb: Rgb][] = [
  [0.8, [255, 255, 255]],
  [1.05, [240, 240, 243]],
  [2.94, [240, 240, 243]],
  [3.08, [11, 11, 13]],
  [6.96, [11, 11, 13]],
  [7.06, [245, 245, 247]],
  [7.94, [245, 245, 247]],
  [8.06, [223, 225, 232]],
];

export function groundAt(t: number): string {
  const next = GROUND.findIndex(([at]) => t < at);
  const [to, b] = GROUND.at(next) ?? [0, [255, 255, 255]];
  const [from, a] = GROUND[next - 1] ?? [to - 1, b];
  const v = span(t, from, to);
  return `rgb(${a.map((channel, i) => Math.round(mix(channel, b[i] ?? channel, v))).join()})`;
}

export function isNight(t: number) {
  return t > 3.03 && t < 6.99;
}
