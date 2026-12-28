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

export function createPlanetarySurfaceRenderer(host, surface, latitude, longitude, radiusKm) {
  const chunkSize = Math.max(2500, Math.min(12_000, radiusKm * 0.002));
  const chunkRadius = 5;
  const centerLat = latitude * Math.PI / 180;
  const centerLon = longitude * Math.PI / 180;
  const radius = radiusKm * 1000;
  const longitudeScale = Math.max(0.08, Math.cos(centerLat));
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide
  });
  const terrainChunks = new Map();
  const pendingChunks = [];
  let chunkCenterX = 0;
  let chunkCenterZ = 0;

  function buildChunk(chunkX, chunkZ, segments) {
    const geometry = new THREE.PlaneGeometry(chunkSize, chunkSize, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    const positions = geometry.attributes.position;
    const heights = new Float32Array(positions.count);
    const colors = new Float32Array(positions.count * 3);
    const chunkOriginX = (chunkX + 0.5) * chunkSize;
    const chunkOriginZ = (chunkZ + 0.5) * chunkSize;
    const color = new THREE.Color();

    for (let i = 0; i < positions.count; i++) {
      const east = chunkOriginX + positions.getX(i);
      const north = chunkOriginZ - positions.getZ(i);
      const lat = centerLat + north / radius;
      const lon = centerLon + east / (radius * longitudeScale);
      const baseHeight = surface.heightMeters(lon, lat, radius);
      // Project the tangent-plane coordinates onto the planet's sphere.
      // Without this term every chunk lies on one flat plane, producing the
      // artificial rolling sheet and an abrupt finite-world edge.
      const surfaceDistanceSq = east * east + north * north;
      const safeDistanceSq = Math.min(surfaceDistanceSq, radius * radius * 0.20);
      const radialDrop = radius - Math.sqrt(Math.max(1, radius * radius - safeDistanceSq));
      const height = baseHeight;
      heights[i] = height;
      positions.setY(i, height * 1.65 - radialDrop);
    }

    geometry.computeVertexNormals();
    // Positions are edited after PlaneGeometry construction; refresh bounds so
    // Three.js frustum culling cannot incorrectly discard whole terrain chunks.
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const normals = geometry.attributes.normal;
    for (let i = 0; i < positions.count; i++) {
      const h = heights[i];
      const slope = 1 - Math.max(0, normals.getY(i));
      const east = chunkOriginX + positions.getX(i);
      const north = chunkOriginZ - positions.getZ(i);
      const lat = centerLat + north / radius;
      const lon = centerLon + east / (radius * longitudeScale);
      const sampled = typeof surface.sample === 'function'
        ? surface.sample(lon, lat)
        : (h < 0 ? [35, 77, 104] : [100, 126, 76]);
      color.setRGB(sampled[0] / 255, sampled[1] / 255, sampled[2] / 255);
      const altitudeShade = THREE.MathUtils.clamp(1.06 - Math.max(0, h) / 26000, 0.72, 1.06);
      const slopeShade = THREE.MathUtils.clamp(1 - slope * 0.62, 0.48, 1);
      const variation = altitudeShade * slopeShade;
      colors[i * 3] = color.r * variation;
      colors[i * 3 + 1] = color.g * variation;
      colors[i * 3 + 2] = color.b * variation;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geometry, terrainMaterial);
    mesh.position.set(chunkOriginX, 0, -chunkOriginZ);
    mesh.userData.chunkKey = chunkX + ',' + chunkZ;
    return mesh;
  }

  // Keep a uniform edge tessellation until stitched LOD boundaries are
  // implemented. Different resolutions on adjacent chunks create T-junctions
  // that appear as black cracks at grazing angles.
  function desiredSegments() { return 32; }

  function refreshChunkQueue() {
    const wanted = new Map();
    for (let dz = -chunkRadius; dz <= chunkRadius; dz++) {
      for (let dx = -chunkRadius; dx <= chunkRadius; dx++) {
        const x = chunkCenterX + dx;
        const z = chunkCenterZ + dz;
        const distance = Math.max(Math.abs(dx), Math.abs(dz));
        wanted.set(x + ',' + z, { x, z, segments: desiredSegments(distance) });
      }
    }

    for (const [key, mesh] of terrainChunks) {
      const request = wanted.get(key);
      if (!request || mesh.userData.segments !== request.segments) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        terrainChunks.delete(key);
      } else {
        wanted.delete(key);
      }
    }
    pendingChunks.length = 0;
    for (const request of wanted.values()) pendingChunks.push(request);
    // Build nearest chunks first so the player always has nearby ground.
    pendingChunks.sort((a, b) =>
      Math.max(Math.abs(a.x - chunkCenterX), Math.abs(a.z - chunkCenterZ)) -
      Math.max(Math.abs(b.x - chunkCenterX), Math.abs(b.z - chunkCenterZ))
    );
  }

  function updateTerrainStreaming() {
    const nextX = Math.floor(camera.position.x / chunkSize);
    const nextZ = Math.floor(-camera.position.z / chunkSize);
    if (nextX !== chunkCenterX || nextZ !== chunkCenterZ) {
      chunkCenterX = nextX;
      chunkCenterZ = nextZ;
      refreshChunkQueue();
    }
    // Build a small batch each frame: enough to keep ahead of travel without
    // creating a single large synchronous terrain-generation stall.
    for (let built = 0; built < 2 && pendingChunks.length; built++) {
      const request = pendingChunks.shift();
      const key = request.x + ',' + request.z;
      if (terrainChunks.has(key)) continue;
      const mesh = buildChunk(request.x, request.z, request.segments);
      mesh.userData.segments = request.segments;
      terrainChunks.set(key, mesh);
      scene.add(mesh);
    }
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7894a5');
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1_000_000, 32, 20),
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
          vec3 skyColor = mix(horizon, zenith, smoothstep(0.02, 0.92, h));
          float glow = exp(-pow((h - 0.52) * 15.0, 2.0));
          skyColor += vec3(0.16, 0.12, 0.07) * glow;
          gl_FragColor = vec4(skyColor, 1.0);
        }`
    })
  );
  sky.renderOrder = -10;
  scene.add(sky);
  scene.add(new THREE.HemisphereLight('#e4f2ff', '#554b36', 1.8));
  const sun = new THREE.DirectionalLight('#fff0d4', 2.2);
  sun.position.set(-24_000, 35_000, 18_000);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(62, 1, 1, 2_500_000);
  camera.up.set(0, 1, 0);
  camera.position.set(0, 6200, 15_000);
  camera.rotation.order = 'YXZ';
  camera.lookAt(0, 0, 0);
  let yaw = camera.rotation.y;
  let pitch = camera.rotation.x;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.className = 'core-surface-canvas';
  renderer.domElement.setAttribute('aria-label', 'CORE procedural planetary surface');
  host.appendChild(renderer.domElement);

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const keys = new Set();
  const onPointerDown = event => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
  };
  const onPointerMove = event => {
    if (!dragging) return;
    yaw -= (event.clientX - lastX) * 0.003;
    pitch = THREE.MathUtils.clamp(pitch - (event.clientY - lastY) * 0.002, -1.35, -0.04);
    lastX = event.clientX;
    lastY = event.clientY;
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
    updateTerrainStreaming();
    // Keep the procedural sky centered on the camera. A fixed sky sphere
    // eventually leaves the camera behind and exposes the clear-color void.
    sky.position.copy(camera.position);
    renderer.render(scene, camera);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  refreshChunkQueue();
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
      for (const mesh of terrainChunks.values()) mesh.geometry.dispose();
      terrainChunks.clear();
      pendingChunks.length = 0;
      terrainMaterial.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
