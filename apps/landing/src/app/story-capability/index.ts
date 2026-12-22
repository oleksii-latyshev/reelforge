export type StoryCapability = 'live' | 'no-webgl' | 'reduced-motion';

export type Browser = { reducedMotion: boolean; drawsOffTheMainThread: boolean };

export function storyCapability({
  reducedMotion,
  drawsOffTheMainThread,
}: Browser): StoryCapability {
  if (reducedMotion) return 'reduced-motion';
  return drawsOffTheMainThread ? 'live' : 'no-webgl';
}

export const readBrowser = (): Browser => ({
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  drawsOffTheMainThread:
    typeof WebGL2RenderingContext !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    'transferControlToOffscreen' in HTMLCanvasElement.prototype,
});
