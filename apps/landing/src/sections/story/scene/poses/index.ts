import { mix, step } from '@/shared/helpers/easing';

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
  if (next <= 0) return b;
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
