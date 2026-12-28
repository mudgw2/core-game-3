import * as THREE from 'three';

export function createPlanetarySurfaceRenderer(host, surface, latitude, longitude, radiusKm) {
  const width = 72_000;
  const segments = 220;
  const geometry = new THREE.PlaneGeometry(width, width, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position;
  const colors = [];
  const centerLat = latitude * Math.PI / 180;
  const centerLon = longitude * Math.PI / 180;
  const radius = radiusKm * 1000;
  const heights = new Float32Array(positions.count);

  for (let i = 0; i < positions.count; i++) {
    const east = positions.getX(i);
    const north = -positions.getZ(i);
    const lat = centerLat + north / radius;
    const lon = centerLon + east / (radius * Math.max(0.08, Math.cos(centerLat)));
    const h = surface.heightMeters(lon, lat, radius);
    heights[i] = h;
    positions.setY(i, h * 2.2);
  }

  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  for (let i = 0; i < positions.count; i++) {
    const h = heights[i];
    const slope = 1 - Math.max(0, normals.getY(i));
    let color;
    if (h < 0) color = new THREE.Color('#31566b');
    else if (slope > 0.42 || h > 3200) color = new THREE.Color('#89877f');
    else if (h > 1500) color = new THREE.Color('#777b68');
    else if (h > 450) color = new THREE.Color('#777f58');
    else color = new THREE.Color('#647d50');
    const variation = 0.88 + ((i * 1103515245 + 12345) >>> 28) / 120;
    colors.push(color.r * variation, color.g * variation, color.b * variation);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide
  });
  const terrain = new THREE.Mesh(geometry, material);
  terrain.frustumCulled = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#91b7c8');
  scene.fog = new THREE.Fog('#91b7c8', 48_000, 115_000);
  scene.add(terrain);
  scene.add(new THREE.HemisphereLight('#e4f2ff', '#554b36', 1.8));
  const sun = new THREE.DirectionalLight('#fff0d4', 2.2);
  sun.position.set(-24_000, 35_000, 18_000);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(62, 1, 1, 180_000);
  camera.up.set(0, 1, 0);
  camera.position.set(0, 6200, 15_000);
  camera.rotation.order = 'YXZ';
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.className = 'core-surface-canvas';
  renderer.domElement.setAttribute('aria-label', 'CORE procedural planetary surface');
  host.appendChild(renderer.domElement);

  // Preserve the downward-facing orientation established by lookAt(). The
  // previous hard-coded near-horizontal pitch overwrote that orientation on
  // the first animation frame, making the terrain appear inverted or vanish.
  let yaw = camera.rotation.y;
  let pitch = camera.rotation.x;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const keys = new Set();
  const onPointerDown = event => {
    dragging = true; lastX = event.clientX; lastY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
  };
  const onPointerMove = event => {
    if (!dragging) return;
    yaw -= (event.clientX - lastX) * 0.003;
    // Keep the view aimed at the ground; never allow the camera to flip
    // through the horizon into an upside-down view.
    pitch = THREE.MathUtils.clamp(pitch - (event.clientY - lastY) * 0.002, -1.35, -0.04);
    lastX = event.clientX; lastY = event.clientY;
  };
  const onPointerUp = () => { dragging = false; };
  const onKeyDown = event => { keys.add(event.code); };
  const onKeyUp = event => { keys.delete(event.code); };
  const onWheel = event => {
    camera.position.multiplyScalar(event.deltaY > 0 ? 1.12 : 0.89);
    camera.position.y = Math.max(500, Math.min(12_000, camera.position.y));
    camera.position.z = Math.max(1800, Math.min(32_000, camera.position.z));
  };
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  let frame = 0;
  let active = true;
  const direction = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  function resize() {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function animate() {
    if (!active) return;
    frame = requestAnimationFrame(animate);
    const speed = keys.has('ShiftLeft') ? 900 : 260;
    camera.getWorldDirection(forward);
    right.crossVectors(forward, camera.up).normalize();
    direction.set(0, 0, 0);
    if (keys.has('KeyW')) direction.add(forward);
    if (keys.has('KeyS')) direction.sub(forward);
    if (keys.has('KeyD')) direction.add(right);
    if (keys.has('KeyA')) direction.sub(right);
    if (keys.has('KeyR')) direction.y += 1;
    if (keys.has('KeyF')) direction.y -= 1;
    if (direction.lengthSq()) camera.position.addScaledVector(direction.normalize(), speed / 60);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  animate();

  return {
    destroy() {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      geometry.dispose(); material.dispose(); renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
