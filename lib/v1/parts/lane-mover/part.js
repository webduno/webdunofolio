import { clamp, damp } from '../../math/scalar.js';

export function createLaneMover(options = {}) {
  const lanes = options.lanes ?? [-2.2, 0, 2.2];
  return {
    lanes,
    index: options.index ?? 1,
    x: lanes[options.index ?? 1],
    y: options.y ?? 0.6,
    z: options.z ?? 0,
    w: options.w ?? 0.8,
    h: options.h ?? 1.1,
    d: options.d ?? 0.8,
    snap: options.snap ?? 12,
  };
}

export function shiftLane(state, dir) {
  state.index = clamp(state.index + dir, 0, state.lanes.length - 1);
  return state;
}

export function stepLaneMover(state, dt) {
  state.x = damp(state.x, state.lanes[state.index], state.snap, dt);
  return state;
}

export function createRunnerMesh(THREE, state, color = 0x7dffb3) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(state.w, state.h, state.d),
    new THREE.MeshStandardMaterial({ color, roughness: 0.35 })
  );
  mesh.castShadow = true;
  mesh.position.set(state.x, state.y, state.z);
  return mesh;
}

export function syncRunnerMesh(mesh, state) {
  mesh.position.set(state.x, state.y, state.z);
}
