import { STEP_WIDTH } from '@/core/workflow-draft';

const LOOP_DROP = 32;

type Ends = { sourceX: number; sourceY: number; targetX: number; targetY: number };

export function loopPath(ends: Ends, halfHeight: number): [string, number, number] {
  const from = { x: ends.sourceX - STEP_WIDTH / 2, y: ends.sourceY + halfHeight };
  const to = { x: ends.targetX + STEP_WIDTH / 2, y: ends.targetY + halfHeight };
  const low = Math.max(from.y, to.y) + LOOP_DROP;
  const path = `M ${from.x} ${from.y} C ${from.x} ${low}, ${to.x} ${low}, ${to.x} ${to.y}`;
  return [path, (from.x + to.x) / 2, (from.y + to.y) / 2 + (LOOP_DROP * 3) / 4];
}
