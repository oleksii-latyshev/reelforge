import type { Size, State } from '../messages';

export const FOV = 30;
const SLOPE = Math.tan((FOV / 2 / 180) * Math.PI);
const VIEW_HEIGHT = 4;
const DISTANCE = VIEW_HEIGHT / 2 / SLOPE;

export type View = { half: number; tall: boolean };

export function viewOf({ width, height }: Size): View {
  const aspect = width / height;
  return { half: 2 * aspect, tall: aspect < 1 };
}

export function mainPlace({ half, tall }: View) {
  return tall ? { x: 0, y: -0.72, z: 0, s: 1.16 } : { x: half * 0.42, y: -0.14, z: 0, s: 1.64 };
}

export function cameraAt({ x, y }: State['tilt']): [number, number, number] {
  return [x * 0.7, -y * 0.4, DISTANCE];
}

export function project(x: number, y: number, tilt: State['tilt'], { width, height }: Size) {
  const [cx, cy, cz] = cameraAt(tilt);
  const flat = Math.hypot(cx, cz);
  const far = Math.hypot(cx, cy, cz);
  const right = (x * cz) / flat;
  const up = (y * flat) / far - (x * cx * cy) / (flat * far);
  const depth = far - (x * cx + y * cy) / far;
  const scale = height / 2 / (depth * SLOPE);
  return { left: width / 2 + right * scale, top: height / 2 - up * scale };
}
