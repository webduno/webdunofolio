import * as THREE from 'three';

export function createView(options = {}) {
  const canvasParent = options.parent || document.body;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: !!options.alpha });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = options.shadows !== false;
  canvasParent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.background ?? 0x0b1020);

  const camera = new THREE.PerspectiveCamera(
    options.fov ?? 55,
    window.innerWidth / window.innerHeight,
    options.near ?? 0.1,
    options.far ?? 200
  );
  camera.position.set(options.cameraX ?? 0, options.cameraY ?? 8, options.cameraZ ?? 14);
  camera.lookAt(options.lookX ?? 0, options.lookY ?? 0, options.lookZ ?? 0);

  const hemi = new THREE.HemisphereLight(0xddeeff, 0x223344, 0.9);
  const sun = new THREE.DirectionalLight(0xffffff, 0.85);
  sun.position.set(6, 12, 8);
  sun.castShadow = true;
  scene.add(hemi, sun);

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  window.addEventListener('resize', resize);

  return {
    THREE,
    renderer,
    scene,
    camera,
    resize,
    render() {
      renderer.render(scene, camera);
    },
    dispose() {
      window.removeEventListener('resize', resize);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
