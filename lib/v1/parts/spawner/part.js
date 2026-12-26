import { pick } from '../../math/scalar.js';

export function createSpawner(options = {}) {
  return {
    lanes: options.lanes ?? [-2.2, 0, 2.2],
    interval: options.interval ?? 0.9,
    timer: 0,
    speed: options.speed ?? 10,
    items: [],
  };
}

export function stepSpawner(state, dt, spawnZ = -28) {
  state.timer += dt;
  if (state.timer >= state.interval) {
    state.timer = 0;
    state.items.push({
      lane: pick([0, 1, 2]),
      x: 0,
      y: 0.55,
      z: spawnZ,
      w: 0.9,
      h: 1.1,
      d: 0.9,
      alive: true,
    });
    state.items[state.items.length - 1].x = state.lanes[state.items[state.items.length - 1].lane];
  }

  for (const item of state.items) {
    item.z += state.speed * dt;
  }
  state.items = state.items.filter((item) => item.alive && item.z < 8);
  return state;
}

export function createObstacleMesh(THREE, item) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(item.w, item.h, item.d),
    new THREE.MeshStandardMaterial({ color: 0xff6b6b, roughness: 0.4 })
  );
  mesh.castShadow = true;
  mesh.position.set(item.x, item.y, item.z);
  return mesh;
}
