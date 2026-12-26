export function aabb2(x, y, w, h) {
  return { x, y, w, h };
}

export function overlaps2(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function containsPoint2(box, x, y) {
  return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
}

export function aabb3(x, y, z, w, h, d) {
  return { x, y, z, w, h, d };
}

export function overlaps3(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y &&
    a.z < b.z + b.d &&
    a.z + a.d > b.z
  );
}

export function centerAabb3(meshPosition, size) {
  return {
    x: meshPosition.x - size.w * 0.5,
    y: meshPosition.y - size.h * 0.5,
    z: meshPosition.z - size.d * 0.5,
    w: size.w,
    h: size.h,
    d: size.d,
  };
}
