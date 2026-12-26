import { randSign } from '../../math/scalar.js';

export function createBallState(options = {}) {
  return {
    x: options.x ?? 0,
    y: options.y ?? 0.4,
    z: options.z ?? 0,
    r: options.r ?? 0.28,
    vx: options.vx ?? 7,
    vz: options.vz ?? 3,
    speed: options.speed ?? 8,
  };
}

export function resetBall(state, direction = randSign()) {
  state.x = 0;
  state.z = 0;
  state.vx = direction * state.speed;
  state.vz = randSign() * state.speed * 0.45;
  return state;
}

export function stepBall(state, dt) {
  state.x += state.vx * dt;
  state.z += state.vz * dt;
  return state;
}

export function bounceBallZ(state, minZ, maxZ) {
  if (state.z - state.r < minZ) {
    state.z = minZ + state.r;
    state.vz = Math.abs(state.vz);
  }
  if (state.z + state.r > maxZ) {
    state.z = maxZ - state.r;
    state.vz = -Math.abs(state.vz);
  }
  return state;
}

export function hitPaddle(ball, paddle) {
  const withinX = Math.abs(ball.x - paddle.x) <= paddle.w * 0.5 + ball.r;
  const withinZ = Math.abs(ball.z - paddle.z) <= paddle.d * 0.5 + ball.r;
  return withinX && withinZ;
}

export function bounceBallFromPaddle(ball, paddle, direction) {
  ball.vx = Math.abs(ball.vx) * direction;
  const offset = (ball.z - paddle.z) / (paddle.d * 0.5);
  ball.vz = offset * ball.speed * 0.85;
  ball.x = paddle.x + direction * (paddle.w * 0.5 + ball.r + 0.01);
  return ball;
}

export function createBallMesh(THREE, state, color = 0xffe08a) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(state.r, 24, 16),
    new THREE.MeshStandardMaterial({ color, roughness: 0.3 })
  );
  mesh.castShadow = true;
  mesh.position.set(state.x, state.y, state.z);
  return mesh;
}

export function syncBallMesh(mesh, state) {
  mesh.position.set(state.x, state.y, state.z);
}
