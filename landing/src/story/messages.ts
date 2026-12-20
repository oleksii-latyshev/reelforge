/** What the page tells the scene's worker, and what it hears back. */
export type ToScene =
  | { type: 'start'; canvas: OffscreenCanvas; size: Size }
  | { type: 'size'; size: Size }
  | { type: 'state'; state: State }
  | { type: 'active'; active: boolean };
export type FromScene = 'ready' | 'failed';

export type Size = { width: number; height: number; ratio: number };
/** The playhead, the tilt from the pointer and the second of the narration that is heard. */
export type State = { t: number; tilt: { x: number; y: number }; second: number };
