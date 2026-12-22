import { expect, test } from 'bun:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { cameraAt, FOV, project } from './index';

test('puts a point where the 3D camera puts it', () => {
  const size = { width: 1440, height: 900, ratio: 1 };
  for (const tilt of [
    { x: 0, y: 0 },
    { x: 0.5, y: -0.4 },
    { x: -0.3, y: 0.5 },
  ]) {
    const camera = new PerspectiveCamera(FOV, size.width / size.height, 0.1, 60);
    camera.position.set(...cameraAt(tilt));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const at = new Vector3(1.3, -0.14, 0).project(camera);
    const { left, top } = project(1.3, -0.14, tilt, size);
    expect(left).toBeCloseTo(((at.x + 1) / 2) * size.width, 3);
    expect(top).toBeCloseTo(((1 - at.y) / 2) * size.height, 3);
  }
});
