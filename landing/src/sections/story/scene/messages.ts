export type ToScene =
  | { type: 'start'; canvas: OffscreenCanvas; size: Size }
  | { type: 'size'; size: Size }
  | { type: 'state'; state: State }
  | { type: 'active'; active: boolean };
export type FromScene = 'ready' | 'failed';

export type Size = { width: number; height: number; ratio: number };
export type State = { t: number; tilt: { x: number; y: number }; second: number };
