export function createInput(target = window) {
  const keys = new Set();
  const pointer = { x: 0, y: 0, down: false, dx: 0, dy: 0 };
  let lastX = 0;
  let lastY = 0;

  function onKeyDown(event) {
    keys.add(event.code);
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onPointerMove(event) {
    const point = event.touches ? event.touches[0] : event;
    pointer.dx = point.clientX - lastX;
    pointer.dy = point.clientY - lastY;
    pointer.x = point.clientX;
    pointer.y = point.clientY;
    lastX = point.clientX;
    lastY = point.clientY;
  }

  function onPointerDown(event) {
    pointer.down = true;
    onPointerMove(event);
  }

  function onPointerUp() {
    pointer.down = false;
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('pointermove', onPointerMove);
  target.addEventListener('pointerdown', onPointerDown);
  target.addEventListener('pointerup', onPointerUp);

  return {
    keys,
    pointer,
    down(code) {
      return keys.has(code);
    },
    axisX() {
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    axisY() {
      const up = keys.has('ArrowUp') || keys.has('KeyW');
      const down = keys.has('ArrowDown') || keys.has('KeyS');
      return (up ? 1 : 0) - (down ? 1 : 0);
    },
    consumeSwipe(threshold = 40) {
      if (Math.abs(pointer.dx) < threshold) return 0;
      const dir = pointer.dx > 0 ? 1 : -1;
      pointer.dx = 0;
      return dir;
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('pointerup', onPointerUp);
    },
  };
}
