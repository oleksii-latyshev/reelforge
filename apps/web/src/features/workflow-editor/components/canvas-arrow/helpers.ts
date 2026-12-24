import { STEP_WIDTH } from '@/core/workflow-draft';

const LOOP_DROP = 32;
const LABEL_LIFT = 11;
const STACKED_ARROW = 32;
const STACKED_LOOP = 122;

type Ends = { sourceX: number; sourceY: number; targetX: number; targetY: number };

type Path = [path: string, labelX: number, labelY: number];

export function loopPath(ends: Ends, halfHeight: number): Path {
  const from = { x: ends.sourceX - STEP_WIDTH / 2, y: ends.sourceY + halfHeight };
  const to = { x: ends.targetX + STEP_WIDTH / 2, y: ends.targetY + halfHeight };
  const low = Math.max(from.y, to.y) + LOOP_DROP;
  const path = `M ${from.x} ${from.y} C ${from.x} ${low}, ${to.x} ${low}, ${to.x} ${to.y}`;
  return [path, (from.x + to.x) / 2, (from.y + to.y) / 2 + (LOOP_DROP * 3) / 4];
}

export function stackedPath(ends: Ends, halfHeight: number, isLoop: boolean): Path | null {
  const left = ends.sourceX - STEP_WIDTH;
  const isSameColumn = Math.abs(left - ends.targetX) < STEP_WIDTH / 4;
  const distance = ends.targetY - ends.sourceY;
  if (!isSameColumn || Math.abs(distance) <= halfHeight * 2) return null;
  const x = left + (isLoop ? STACKED_LOOP : STACKED_ARROW);
  const side = Math.sign(distance) * halfHeight;
  const [from, to] = [ends.sourceY + side, ends.targetY - side];
  return [`M ${x} ${from} L ${x} ${to}`, x, (from + to) / 2];
}

export function labelSpot(ends: Ends, x: number, y: number) {
  const isLevel = Math.abs(ends.sourceY - ends.targetY) < LABEL_LIFT;
  return isLevel && ends.targetX > ends.sourceX
    ? { place: 'above' as const, x, y: y - LABEL_LIFT }
    : { place: 'across' as const, x, y };
}
