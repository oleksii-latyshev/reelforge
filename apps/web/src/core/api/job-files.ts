import type { Scene } from '.';

export function fileUrl(jobId: string, path: string): string {
  const parts = path.split('/').map(encodeURIComponent).join('/');
  return `/api/jobs/${encodeURIComponent(jobId)}/files/${parts}`;
}

export function keyframeUrl(jobId: string, scene: Scene): string | null {
  if (scene.keyframe === null) return null;
  const version = scene.keyframe_version === null ? '' : `?v=${scene.keyframe_version}`;
  return `${fileUrl(jobId, scene.keyframe)}${version}`;
}
