export function createArenaState(options = {}) {
  return {
    width: options.width ?? 16,
    depth: options.depth ?? 10,
    wall: options.wall ?? 0.3,
  };
}

export function createArenaMeshes(THREE, state) {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(state.width, 0.2, state.depth),
    new THREE.MeshStandardMaterial({ color: 0x16324f, roughness: 0.8 })
  );
  floor.receiveShadow = true;
  floor.position.y = -0.1;
  group.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2d6a8f, roughness: 0.5 });
  const north = new THREE.Mesh(new THREE.BoxGeometry(state.width, 0.6, state.wall), wallMat);
  const south = north.clone();
  north.position.set(0, 0.3, -state.depth * 0.5);
  south.position.set(0, 0.3, state.depth * 0.5);
  group.add(north, south);

  const mid = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.05, state.depth - 0.4),
    new THREE.MeshStandardMaterial({ color: 0x9ad7ff })
  );
  mid.position.y = 0.03;
  group.add(mid);
  return group;
}

export function arenaBounds(state) {
  return {
    minX: -state.width * 0.5,
    maxX: state.width * 0.5,
    minZ: -state.depth * 0.5 + state.wall,
    maxZ: state.depth * 0.5 - state.wall,
  };
}
