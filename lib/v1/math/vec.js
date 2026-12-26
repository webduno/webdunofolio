export function vec2(x = 0, y = 0) {
  return { x, y };
}

export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function add2(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function add3(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale2(v, s) {
  return { x: v.x * s, y: v.y * s };
}

export function scale3(v, s) {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function length2(v) {
  return Math.hypot(v.x, v.y);
}

export function length3(v) {
  return Math.hypot(v.x, v.y, v.z);
}

export function normalize2(v) {
  const len = length2(v) || 1;
  return { x: v.x / len, y: v.y / len };
}

export function normalize3(v) {
  const len = length3(v) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function copy3(target, source) {
  target.x = source.x;
  target.y = source.y;
  target.z = source.z;
  return target;
}
