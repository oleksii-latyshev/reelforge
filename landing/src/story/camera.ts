import type { Size, State } from './messages.js';
import type { View } from './timeline.js';

/** The scene's camera in plain numbers, so the page can lay the video over the 3D cards. */
export const FOV = 30;
const SLOPE = Math.tan((FOV / 2 / 180) * Math.PI);
export const DISTANCE = 2 / SLOPE; // from here the view is 4 units high

export const viewOf = ({ width, height }: Size): View => {
  const aspect = width / height;
  return { half: 2 * aspect, tall: aspect < 1 };
};

export const cameraAt = ({ x, y }: State['tilt']): [number, number, number] => [
  x * 0.7,
  -y * 0.4,
  DISTANCE,
];

/** Where the point (x, y, 0) is on the stage, in pixels. The camera looks at the centre. */
export function project(x: number, y: number, tilt: State['tilt'], { width, height }: Size) {
  const [cx, cy, cz] = cameraAt(tilt);
  const flat = Math.hypot(cx, cz);
  const far = Math.hypot(cx, cy, cz);
  // The camera's right and up directions; the depth is measured along its view.
  const right = (x * cz) / flat;
  const up = (y * flat) / far - (x * cx * cy) / (flat * far);
  const depth = far - (x * cx + y * cy) / far;
  const scale = height / 2 / (depth * SLOPE);
  return { left: width / 2 + right * scale, top: height / 2 - up * scale };
}
