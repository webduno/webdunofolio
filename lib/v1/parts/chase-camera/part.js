import { damp } from '../../math/scalar.js';

export function createChaseCamera(camera, options = {}) {
  return {
    camera,
    height: options.height ?? 4.2,
    distance: options.distance ?? 7.5,
    lookAhead: options.lookAhead ?? -6,
    follow: options.follow ?? 6,
  };
}

export function stepChaseCamera(state, target, dt) {
  const cam = state.camera;
  cam.position.x = damp(cam.position.x, target.x, state.follow, dt);
  cam.position.y = damp(cam.position.y, target.y + state.height, state.follow, dt);
  cam.position.z = damp(cam.position.z, target.z + state.distance, state.follow, dt);
  cam.lookAt(target.x, target.y + 0.6, target.z + state.lookAhead);
}
