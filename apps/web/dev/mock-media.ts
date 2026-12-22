// Dev-only media for the mock API: placeholder keyframes and a test-pattern video.

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { SceneModel as Scene } from '../src/core/api/bindings/openapi';

export /** A 576×1024 placeholder; its hue follows the version, so a redrawn keyframe visibly changes. */
function keyframeSvg(scene: Scene): string {
  const hue = (scene.keyframe_version ?? 0) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024" viewBox="0 0 576 1024">
<rect width="576" height="1024" fill="hsl(${hue} 55% 60%)"/>
<text x="288" y="540" font-family="sans-serif" font-size="160" text-anchor="middle" fill="#fff">${scene.number}</text>
</svg>`;
}

export async function renderTestVideo(): Promise<Buffer> {
  const output = join(tmpdir(), 'reelforge-mock-final.mp4');
  await promisify(execFile)('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=540x960:rate=30:duration=4',
    '-pix_fmt',
    'yuv420p',
    output,
  ]);
  return readFile(output);
}
