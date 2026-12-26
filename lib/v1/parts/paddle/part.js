import { clamp } from '../../math/scalar.js';

export function createPaddleState(options = {}) {
  return {
    x: options.x ?? 0,
    y: options.y ?? 0.4,
    z: options.z ?? 0,
    w: options.w ?? 0.4,
    h: options.h ?? 0.4,
    d: options.d ?? 2.4,
    speed: options.speed ?? 10,
    minZ: options.minZ ?? -4,
    maxZ: options.maxZ ?? 4,
  };
}

export function movePaddle(state, axis, dt) {
  state.z = clamp(state.z + axis * state.speed * dt, state.minZ, state.maxZ);
  return state;
}

export function followPaddle(state, targetZ, dt, lerpSpeed = 8) {
  const next = state.z + (targetZ - state.z) * Math.min(1, lerpSpeed * dt);
  state.z = clamp(next, state.minZ, state.maxZ);
  return state;
}

export function createPaddleMesh(THREE, state, color = 0x7ad7ff) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(state.w, state.h, state.d),
    new THREE.MeshStandardMaterial({ color, roughness: 0.4 })
  );
  mesh.castShadow = true;
  mesh.position.set(state.x, state.y, state.z);
  return mesh;
}

export function syncPaddleMesh(mesh, state) {
  mesh.position.set(state.x, state.y, state.z);
}
