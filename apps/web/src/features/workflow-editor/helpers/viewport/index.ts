import { STEP_WIDTH } from '@/core/workflow-draft';

const MARGIN = 32;
const EDGE = 16;
const EDIT_BAR_ROOM = 72;
const ZOOM_BAR_ROOM = 56;
const PANEL = { width: 320, sheetBelow: 640, sheetShare: 0.6 };
export const MIN_READABLE_ZOOM = 0.7;
export const MAX_ZOOM = 1.5;

type Size = { width: number; height: number };
type Viewport = { x: number; y: number; zoom: number };

export function isPhone(canvasWidth: number): boolean {
  return canvasWidth < PANEL.sheetBelow;
}

export function freeArea(canvas: Size): Size {
  return isPhone(canvas.width)
    ? { width: canvas.width, height: canvas.height * (1 - PANEL.sheetShare) }
    : { width: canvas.width - PANEL.width, height: canvas.height - ZOOM_BAR_ROOM };
}

function shift(start: number, size: number, room: number, first: number): number {
  const end = Math.min(0, room - EDGE - (start + size));
  return start + end < first ? first - start : end;
}

export function reveal(
  position: { x: number; y: number },
  stepHeight: number,
  viewport: Viewport,
  free: Size,
): Viewport {
  const { x, y, zoom } = viewport;
  return {
    x: x + shift(x + position.x * zoom, STEP_WIDTH * zoom, free.width, EDGE),
    y: y + shift(y + position.y * zoom, stepHeight * zoom, free.height, EDIT_BAR_ROOM),
    zoom,
  };
}

export function fitViewport(
  steps: readonly {
    readonly position: { readonly x: number; readonly y: number };
    readonly width?: number;
    readonly height?: number;
  }[],
  stepHeight: number,
  canvas: Size,
): Viewport {
  if (steps.length === 0) return { x: 0, y: 0, zoom: 1 };
  const xs = steps.map((step) => step.position.x);
  const ys = steps.map((step) => step.position.y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const width =
    Math.max(...steps.map(({ position, width = STEP_WIDTH }) => position.x + width)) - left;
  const height =
    Math.max(...steps.map(({ position, height = stepHeight }) => position.y + height)) - top;
  const whole = Math.min(
    (canvas.width - 2 * MARGIN) / width,
    (canvas.height - 2 * MARGIN) / height,
  );
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_READABLE_ZOOM, whole));
  return {
    x: Math.max(MARGIN, (canvas.width - width * zoom) / 2) - left * zoom,
    y: Math.max(MARGIN, (canvas.height - height * zoom) / 2) - top * zoom,
    zoom,
  };
}
