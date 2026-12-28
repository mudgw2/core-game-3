import * as THREE from 'three';

/**
 * Local exploration renderer for a point selected on the orbital globe.
 *
 * Terrain vertices are evaluated on the actual planet sphere. Every chunk
 * samples the same canonical longitude/latitude height field, so adjacent
 * chunks share exact edge positions and the orbital and surface views agree.
 */
export function createPlanetarySurfaceRenderer(host, surface, latitude, longitude, radiusKm) {
  const radius = Math.max(1, Number(radiusKm) * 1000);
  const originLat = THREE.MathUtils.degToRad(latitude);
  const originLon = THREE.MathUtils.degToRad(longitude);
  const chunkSize = THREE.MathUtils.clamp(radius * 0.0025, 2500, 18000);
  const chunkRadius = 9;
  const segments = 32;
  const stride = segments + 1;

  // Local east/up/north basis at the selected geographic location.
  const up = new THREE.Vector3(
    Math.cos(originLat) * Math.cos(originLon),
    Math.sin(originLat),
    Math.cos(originLat) * Math.sin(originLon)
  ).normalize();
  const east = new THREE.Vector3(-Math.sin(originLon), 0, Math.cos(originLon)).normalize();
  const north = new THREE.Vector3().crossVectors(up, east).normalize();
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide
  });
  const atmosphereStrength = THREE.MathUtils.clamp(Number(surface.atmosphereStrength ?? 0), 0, 1);
  const atmosphereTint = Array.isArray(surface.atmosphereTint) ? surface.atmosphereTint : [0.62, 0.78, 1];
  const cloudCoverage = THREE.MathUtils.clamp(Number(surface.cloudCoverage ?? 0), 0, 0.96);
  const hasAtmosphere = atmosphereStrength > 0.001;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hasAtmosphere ? '#7897ad' : '#02040a');
  if (hasAtmosphere) scene.fog = new THREE.FogExp2('#9eafb0', 0.0000014);

  const terrainChunks = new Map();
  const pendingChunks = [];
  let chunkCenterX = 0;
  let chunkCenterZ = 0;
  let active = true;
  let frame = 0;

  // Convert a local tangent-plane coordinate to an exact spherical coordinate
  // using the exponential map. This avoids the latitude/longitude stretching
  // and planar geometry that caused the old "rolling sheet" appearance.
  function geographicAt(eastMeters, northMeters) {
    const distance = Math.hypot(eastMeters, northMeters);
    if (distance < 1e-5) return { lon: originLon, lat: originLat, radial: up.clone() };
    const angle = distance / radius;
    const tangent = east.clone().multiplyScalar(eastMeters / distance)
      .addScaledVector(north, northMeters / distance);
    const radial = up.clone().multiplyScalar(Math.cos(angle))
      .addScaledVector(tangent, Math.sin(angle))
      .normalize();
    return {
      lon: Math.atan2(radial.z, radial.x),
      lat: Math.asin(THREE.MathUtils.clamp(radial.y, -1, 1)),
      radial
    };
  }

  function localPoint(radial, heightMeters) {
    const world = radial.clone().multiplyScalar(radius + heightMeters);
    const origin = up.clone().multiplyScalar(radius);
    world.sub(origin);
    return new THREE.Vector3(world.dot(east), world.dot(up), -world.dot(north));
  }

  function terrainHeight(lon, lat) {
    const value = Number(surface.heightMeters(lon, lat));
    return Number.isFinite(value) ? value : 0;
  }

  function terrainColor(lon, lat, height) {
    if (typeof surface.sample === 'function') {
      const rgb = surface.sample(lon, lat);
      if (Array.isArray(rgb) && rgb.length >= 3) {
        return new THREE.Color().setRGB(
          THREE.MathUtils.clamp(Number(rgb[0]) / 255, 0, 1),
          THREE.MathUtils.clamp(Number(rgb[1]) / 255, 0, 1),
          THREE.MathUtils.clamp(Number(rgb[2]) / 255, 0, 1),
          THREE.SRGBColorSpace
        );
      }
    }
    if (height < 0) return new THREE.Color('#285675');
    if (height > 4200) return new THREE.Color('#d7d7d0');
    if (height > 1800) return new THREE.Color('#8b8069');
    if (height > 600) return new THREE.Color('#777f55');
    return new THREE.Color('#708653');
  }

  function buildChunk(chunkX, chunkZ) {
    const vertexCount = stride * stride;
    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const indices = new (vertexCount > 65535 ? Uint32Array : Uint16Array)(segments * segments * 6);
    const originEast = chunkX * chunkSize;
    const originNorth = chunkZ * chunkSize;
    const color = new THREE.Color();
    let index = 0;

    for (let row = 0; row <= segments; row++) {
      const northMeters = originNorth + (row / segments - 0.5) * chunkSize;
      for (let column = 0; column <= segments; column++) {
        const eastMeters = originEast + (column / segments - 0.5) * chunkSize;
        const geo = geographicAt(eastMeters, northMeters);
        const sampled = typeof surface.renderSample === 'function'
          ? surface.renderSample(geo.lon, geo.lat)
          : null;
        const height = sampled ? sampled.heightMeters : terrainHeight(geo.lon, geo.lat);
        const point = localPoint(geo.radial, height);
        const vertex = row * stride + column;
        const p = vertex * 3;
        positions[p] = point.x;
        positions[p + 1] = point.y;
        positions[p + 2] = point.z;

        if (sampled?.color) color.setRGB(sampled.color[0] / 255, sampled.color[1] / 255, sampled.color[2] / 255, THREE.SRGBColorSpace);
        else color.copy(terrainColor(geo.lon, geo.lat, height));
        // Stable geographic shading, not a second unrelated noise field.
        const broadShade = THREE.MathUtils.clamp(1.04 - Math.max(0, height) / 30000, 0.72, 1.04);
        colors[p] = color.r * broadShade;
        colors[p + 1] = color.g * broadShade;
        colors[p + 2] = color.b * broadShade;

        if (row < segments && column < segments) {
          const a = vertex;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          indices[index++] = a; indices[index++] = b; indices[index++] = c;
          indices[index++] = b; indices[index++] = d; indices[index++] = c;
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, terrainMaterial);
    mesh.frustumCulled = true;
    mesh.userData.chunkKey = chunkX + ',' + chunkZ;
    mesh.userData.chunkX = chunkX;
    mesh.userData.chunkZ = chunkZ;
    return mesh;
  }

  function refreshChunkQueue() {
    const wanted = new Set();
    for (let dz = -chunkRadius; dz <= chunkRadius; dz++) {
      for (let dx = -chunkRadius; dx <= chunkRadius; dx++) {
        wanted.add((chunkCenterX + dx) + ',' + (chunkCenterZ + dz));
      }
    }

    // Keep overlapping chunks visible while new edge chunks are generated.
    for (const [key, mesh] of terrainChunks) {
      if (wanted.has(key)) wanted.delete(key);
      else {
        scene.remove(mesh);
        mesh.geometry.dispose();
        terrainChunks.delete(key);
      }
    }

    pendingChunks.length = 0;
    const requests = [];
    for (const key of wanted) {
      const [x, z] = key.split(',').map(Number);
      const dx = x - chunkCenterX;
      const dz = z - chunkCenterZ;
      requests.push({ x, z, distance: dx * dx + dz * dz });
    }
    requests.sort((a, b) => a.distance - b.distance);
    pendingChunks.push(...requests);
  }

  function updateTerrainStreaming() {
    const nextX = Math.floor(camera.position.x / chunkSize);
    const nextZ = Math.floor(-camera.position.z / chunkSize);
    if (nextX !== chunkCenterX || nextZ !== chunkCenterZ) {
      chunkCenterX = nextX;
      chunkCenterZ = nextZ;
      refreshChunkQueue();
    }

    // Build a bounded batch each frame. Nearest chunks are always generated
    // first; existing terrain remains in place during movement.
    for (let built = 0; built < 6 && pendingChunks.length; built++) {
      const request = pendingChunks.shift();
      const key = request.x + ',' + request.z;
      if (terrainChunks.has(key)) continue;
      const mesh = buildChunk(request.x, request.z);
      terrainChunks.set(key, mesh);
      scene.add(mesh);
    }
  }

  // Atmosphere is driven by the world contract. Airless bodies get a
  // starfield; atmospheric worlds get a tinted scattering sky and cloud deck.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1_000_000, 64, 40),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uAtmosphere: { value: atmosphereStrength },
        uAtmosphereTint: { value: new THREE.Vector3(...atmosphereTint) },
        uCloudCoverage: { value: cloudCoverage }
      },
      vertexShader: `varying vec3 vDirection;
        void main() {
          vDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec3 vDirection;
        uniform float uAtmosphere;
        uniform vec3 uAtmosphereTint;
        uniform float uCloudCoverage;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0,0.0)), f.x),
                     mix(hash21(i + vec2(0.0,1.0)), hash21(i + vec2(1.0,1.0)), f.x), f.y);
        }
        void main() {
          vec3 d = normalize(vDirection);
          float elevation = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 rayleigh = mix(vec3(0.82,0.77,0.66), vec3(0.10,0.29,0.48), smoothstep(0.08,0.96,elevation));
          rayleigh = mix(rayleigh, uAtmosphereTint, 0.32);
          float haze = exp(-abs(d.y) * 4.2);
          vec3 skyColor = mix(vec3(0.006,0.009,0.018), rayleigh, clamp(uAtmosphere,0.0,1.0));
          skyColor = mix(skyColor, vec3(0.86,0.79,0.66), haze * uAtmosphere * 0.22);
          float stars = step(0.9975, hash21(floor(d.xz * 1800.0) + floor(d.y * 900.0)));
          skyColor += vec3(stars * (1.0 - uAtmosphere) * 0.9);
          float sun = pow(max(dot(d, normalize(vec3(-0.42,0.58,0.68))),0.0), 24.0);
          skyColor += vec3(0.25,0.18,0.10) * sun * max(0.15,uAtmosphere);
          gl_FragColor = vec4(skyColor,1.0);
        }`
    })
  );
  sky.renderOrder = -1000;
  scene.add(sky);

  const cloudMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: { uCoverage: { value: cloudCoverage }, uOpacity: { value: atmosphereStrength } },
    vertexShader: `varying vec3 vDirection;
      void main() { vDirection = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDirection;
      uniform float uCoverage;
      uniform float uOpacity;
      float hash21(vec2 p) { p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float noise2(vec2 p) { vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1.0,0.0)),f.x),mix(hash21(i+vec2(0.0,1.0)),hash21(i+vec2(1.0,1.0)),f.x),f.y); }
      void main() {
        vec3 d=normalize(vDirection);
        float n=noise2(d.xz*22.0+d.y*13.0)*0.62+noise2(d.xz*53.0-d.y*31.0)*0.38;
        float cloud=smoothstep(1.0-uCoverage*0.9,1.0-uCoverage*0.9+0.13,n);
        float horizon=0.25+0.75*abs(d.y);
        float alpha=cloud*uOpacity*0.34*horizon;
        gl_FragColor=vec4(vec3(0.91,0.94,0.96),alpha);
      }`
  });
  const cloudDome = new THREE.Mesh(new THREE.SphereGeometry(990000, 64, 40), cloudMaterial);
  cloudDome.renderOrder = -900;
  cloudDome.visible = hasAtmosphere && cloudCoverage > 0.015;
  scene.add(cloudDome);
  scene.add(new THREE.HemisphereLight('#dcecff', '#514b3a', 1.45));
  const sun = new THREE.DirectionalLight('#fff0d7', 2.15);
  sun.position.set(-35000, 52000, 28000);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(68, 1, 0.5, 2_500_000);
  camera.position.set(0, 5200, 11500);
  camera.rotation.order = 'YXZ';
  camera.lookAt(0, 0, 0);
  let yaw = camera.rotation.y;
  let pitch = camera.rotation.x;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor('#8ca8b7', 1);
  renderer.domElement.className = 'core-surface-canvas';
  renderer.domElement.setAttribute('aria-label', 'CORE planetary surface exploration');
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
    yaw -= (event.clientX - lastX) * 0.0027;
    pitch = THREE.MathUtils.clamp(pitch - (event.clientY - lastY) * 0.0021, -1.48, 0.18);
    lastX = event.clientX;
    lastY = event.clientY;
  };
  const onPointerUp = () => { dragging = false; };
  const onKeyDown = event => {
    keys.add(event.code);
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF', 'Space'].includes(event.code)) event.preventDefault();
  };
  const onKeyUp = event => keys.delete(event.code);
  const onWheel = event => {
    const factor = event.deltaY > 0 ? 1.16 : 0.86;
    camera.position.multiplyScalar(factor);
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, 120, radius * 0.08);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -radius * 0.08, radius * 0.08);
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const observer = new ResizeObserver(() => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  });
  observer.observe(host);

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const movement = new THREE.Vector3();

  function enforceTerrainClearance() {
    const eastMeters = camera.position.x;
    const northMeters = -camera.position.z;
    const geo = geographicAt(eastMeters, northMeters);
    const ground = localPoint(geo.radial, terrainHeight(geo.lon, geo.lat));
    const minimumY = ground.y + 90;
    if (camera.position.y < minimumY) camera.position.y = minimumY;
  }

  function animate() {
    if (!active) return;
    frame = requestAnimationFrame(animate);

    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    camera.getWorldDirection(forward);
    right.crossVectors(forward, camera.up).normalize();
    movement.set(0, 0, 0);
    if (keys.has('KeyW')) movement.add(forward);
    if (keys.has('KeyS')) movement.sub(forward);
    if (keys.has('KeyD')) movement.add(right);
    if (keys.has('KeyA')) movement.sub(right);
    if (keys.has('KeyR') || keys.has('Space')) movement.y += 1;
    if (keys.has('KeyF')) movement.y -= 1;
    if (movement.lengthSq()) {
      const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 900 : 240;
      camera.position.addScaledVector(movement.normalize(), speed / 60);
      enforceTerrainClearance();
    }

    updateTerrainStreaming();
    sky.position.copy(camera.position);
    renderer.render(scene, camera);
  }

  refreshChunkQueue();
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
      cloudDome.geometry.dispose();
      cloudMaterial.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
