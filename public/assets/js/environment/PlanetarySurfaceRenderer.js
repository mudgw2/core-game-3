import * as THREE from 'three';

function hash2(x, z) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483647.5 - 1;
}

function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = THREE.MathUtils.lerp(hash2(ix, iz), hash2(ix + 1, iz), u);
  const b = THREE.MathUtils.lerp(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), u);
  return THREE.MathUtils.lerp(a, b, v);
}

function localRelief(east, north, baseHeight) {
  // World-space multi-band detail: broad ridges, dissected hills, and
  // smaller rocky relief. Coordinates are relative to the selected location.
  const broad = valueNoise(east / 8500, north / 8500);
  const ridge = 1 - Math.abs(valueNoise(east / 3100 + 19, north / 3100 - 7));
  const hills = valueNoise(east / 950 + 43, north / 950 + 11);
  const fine = valueNoise(east / 260 - 23, north / 260 + 31);
  const rock = valueNoise(east / 74 + 101, north / 74 - 53);
  const landFactor = baseHeight < 0 ? 0.12 : 1;
  return landFactor * (
    broad * 115
    + (ridge - 0.48) * 260
    + hills * 92
    + fine * 27
    + rock * 7
  );
}

export function createPlanetarySurfaceRenderer(host, surface, latitude, longitude, radiusKm) {
  const width = 72_000;
  const segments = 480;
  const geometry = new THREE.PlaneGeometry(width, width, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const centerLat = latitude * Math.PI / 180;
  const centerLon = longitude * Math.PI / 180;
  const radius = radiusKm * 1000;
  const heights = new Float32Array(positions.count);

  for (let i = 0; i < positions.count; i++) {
    const east = positions.getX(i);
    const north = -positions.getZ(i);
    const lat = centerLat + north / radius;
    const lon = centerLon + east / (radius * Math.max(0.08, Math.cos(centerLat)));
    const baseHeight = surface.heightMeters(lon, lat, radius);
    const height = baseHeight + localRelief(east, north, baseHeight);
    heights[i] = height;
    positions.setY(i, height * 1.65);
  }

  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const color = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    const h = heights[i];
    const slope = 1 - Math.max(0, normals.getY(i));
    const detail = valueNoise(positions.getX(i) / 180, positions.getZ(i) / 180);
    // Elevation + slope material blending: water, lowland soil/grass,
    // dry uplands, exposed rock, and high-altitude snow.
    if (h < -80) color.set('#244c68');
    else if (h < 0) color.set('#8c927c');
    else if (h > 4200) color.set('#e1e2df');
    else if (slope > 0.48 || h > 2600) color.set('#77766e');
    else if (h > 1350) color.set('#887e65');
    else if (h > 420) color.set('#777d56');
    else color.set('#64784b');
    const variation = 0.91 + detail * 0.13;
    colors[i * 3] = color.r * variation;
    colors[i * 3 + 1] = color.g * variation;
    colors[i * 3 + 2] = color.b * variation;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide
  });
  const terrain = new THREE.Mesh(geometry, material);
  terrain.frustumCulled = false;

  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(170_000, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vDirection;
        void main() {
          vDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec3 vDirection;
        void main() {
          float h = clamp(normalize(vDirection).y * 0.5 + 0.5, 0.0, 1.0);
          vec3 horizon = vec3(0.70, 0.76, 0.76);
          vec3 zenith = vec3(0.12, 0.29, 0.43);
          float t = smoothstep(0.02, 0.92, h);
          vec3 skyColor = mix(horizon, zenith, t);
          float glow = exp(-pow((h - 0.52) * 15.0, 2.0));
          skyColor += vec3(0.16, 0.12, 0.07) * glow;
          gl_FragColor = vec4(skyColor, 1.0);
        }`
    })
  );
  sky.renderOrder = -10;
  scene.add(sky);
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
