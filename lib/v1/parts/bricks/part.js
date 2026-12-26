import { overlaps2 } from '../../math/aabb.js';

export function createBrickGrid(options = {}) {
  const cols = options.cols ?? 8;
  const rows = options.rows ?? 4;
  const w = options.w ?? 1.4;
  const h = options.h ?? 0.4;
  const d = options.d ?? 0.55;
  const gap = options.gap ?? 0.15;
  const originX = options.originX ?? 0;
  const originZ = options.originZ ?? -3.4;
  const bricks = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      bricks.push({
        alive: true,
        x: originX + (col - (cols - 1) / 2) * (w + gap),
        y: 0.4,
        z: originZ + row * (d + gap),
        w,
        h,
        d,
        color: options.colors ? options.colors[row % options.colors.length] : 0xff8a65,
      });
    }
  }
  return bricks;
}

export function createBrickMeshes(THREE, bricks) {
  return bricks.map((brick) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(brick.w, brick.h, brick.d),
      new THREE.MeshStandardMaterial({ color: brick.color, roughness: 0.45 })
    );
    mesh.castShadow = true;
    mesh.position.set(brick.x, brick.y, brick.z);
    return mesh;
  });
}

export function hitBrick(ball, brick) {
  if (!brick.alive) return false;
  const ballBox = { x: ball.x - ball.r, y: ball.z - ball.r, w: ball.r * 2, h: ball.r * 2 };
  const brickBox = { x: brick.x - brick.w * 0.5, y: brick.z - brick.d * 0.5, w: brick.w, h: brick.d };
  return overlaps2(ballBox, brickBox);
}

export function bounceBallFromBrick(ball, brick) {
  const dx = ball.x - brick.x;
  const dz = ball.z - brick.z;
  if (Math.abs(dx) / brick.w > Math.abs(dz) / brick.d) {
    ball.vx *= -1;
  } else {
    ball.vz *= -1;
  }
  brick.alive = false;
  return ball;
}
