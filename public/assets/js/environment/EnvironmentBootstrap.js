import {
  Engine, Scene, Color3, Color4, Vector3, Quaternion, HemisphericLight, DirectionalLight,
  ArcRotateCamera, Mesh, VertexData, StandardMaterial, MeshBuilder
} from '@babylonjs/core';

const canvas = document.getElementById('environment-canvas');
const status = document.getElementById('environment-status');
const stats = document.getElementById('environment-stats');
const seedInput = document.getElementById('world-seed');
const engine = new Engine(canvas, true, { powerPreference: 'high-performance', antialias: true });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.48, 0.66, 0.76, 1);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogDensity = 0.00065;
scene.fogColor = new Color3(0.48, 0.66, 0.76);

const WORLD_RADIUS = 6371000;
const CHUNK_SIZE = 64;
const CHUNK_SEGMENTS = 32;
const VIEW_RADIUS = 2;
const MOVE_SPEED = 9;
const keys = new Set();
let worldSeed = (seedInput.value || 'CORE-SURFACE-BASELINE-01').trim();
let seed = 0;
let anchorDirection = new Vector3(0, 0.35, 0.94).normalize();
let anchorBasis = null;
let anchorHeight = 0;
let playerX = 0;
let playerZ = 0;
let chunks = new Map();
let buildMilliseconds = 0;
let frameCounter = 0;
let fpsElapsed = 0;

const camera = new ArcRotateCamera('surface-camera', -Math.PI / 2, 1.12, 10, Vector3.Zero(), scene);
camera.lowerRadiusLimit = 5;
camera.upperRadiusLimit = 22;
camera.wheelDeltaPercentage = 0.012;
camera.panningSensibility = 0;
camera.inertia = 0.78;
camera.attachControl(canvas, true);
camera.keysUp = [];
camera.keysDown = [];
camera.keysLeft = [];
camera.keysRight = [];

const ambient = new HemisphericLight('surface-ambient', new Vector3(0.15, 1, 0.1), scene);
ambient.intensity = 0.78;
ambient.groundColor = new Color3(0.28, 0.31, 0.28);
const sun = new DirectionalLight('surface-sun', new Vector3(-0.45, -0.85, 0.3), scene);
sun.position = new Vector3(120, 180, -90);
sun.intensity = 1.15;

const terrainMaterial = new StandardMaterial('surface-terrain-material', scene);
terrainMaterial.diffuseColor = Color3.White();
terrainMaterial.specularColor = new Color3(0.035, 0.035, 0.035);
terrainMaterial.useVertexColors = true;
terrainMaterial.backFaceCulling = true;

const avatarMaterial = new StandardMaterial('surface-avatar-material', scene);
avatarMaterial.diffuseColor = new Color3(0.78, 0.66, 0.39);
avatarMaterial.specularColor = new Color3(0.12, 0.12, 0.12);
const avatar = MeshBuilder.CreateCapsule('player-avatar-proxy', { height: 1.8, radius: 0.34, tessellation: 12 }, scene);
avatar.material = avatarMaterial;
avatar.isPickable = false;

function hash3(x, y, z, s) {
  let h = Math.imul(x + s, 374761393) ^ Math.imul(y - s, 668265263) ^ Math.imul(z + s * 3, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function noise3(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz, s);
  const x00 = c(0,0,0) + (c(1,0,0) - c(0,0,0)) * fx;
  const x10 = c(0,1,0) + (c(1,1,0) - c(0,1,0)) * fx;
  const x01 = c(0,0,1) + (c(1,0,1) - c(0,0,1)) * fx;
  const x11 = c(0,1,1) + (c(1,1,1) - c(0,1,1)) * fx;
  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}
function fbm(x, y, z, s, octaves = 3) {
  let sum = 0, amplitude = 0.5, norm = 0, frequency = 1;
  for (let i = 0; i < octaves; i++) {
    sum += (noise3(x * frequency, y * frequency, z * frequency, s + i * 1013) - 0.5) * 2 * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / norm;
}
function seedNumber() {
  let h = 2166136261;
  for (const c of worldSeed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function basisFor(direction) {
  const reference = Math.abs(direction.y) > 0.94 ? new Vector3(1, 0, 0) : Vector3.Up();
  const east = Vector3.Cross(reference, direction).normalize();
  const north = Vector3.Cross(direction, east).normalize();
  return { east, north };
}
function directionAt(x, z, basis = null, center = anchorDirection) {
  const frame = basis || anchorBasis || basisFor(center);
  const distance = Math.hypot(x, z);
  if (distance < 0.0001) return center.clone();
  const angle = distance / WORLD_RADIUS;
  const tangent = frame.east.scale(x / distance).add(frame.north.scale(z / distance));
  return center.scale(Math.cos(angle)).add(tangent.scale(Math.sin(angle))).normalize();
}
function heightAt(direction) {
  const wx = direction.x * WORLD_RADIUS;
  const wy = direction.y * WORLD_RADIUS;
  const wz = direction.z * WORLD_RADIUS;
  const continent = fbm(wx / 520000, wy / 520000, wz / 520000, seed, 3);
  const regional = fbm(wx / 19000, wy / 19000, wz / 19000, seed + 71, 4);
  const detail = fbm(wx / 1900, wy / 1900, wz / 1900, seed + 149, 3);
  const micro = fbm(wx / 190, wy / 190, wz / 190, seed + 223, 2);
  const ridgeNoise = noise3(wx / 11000 + 13, wy / 11000 - 7, wz / 11000 + 4, seed + 317);
  const ridge = Math.pow(1 - Math.abs(ridgeNoise * 2 - 1), 2.4);
  if (continent < -0.075) return -900 + continent * 900 + regional * 180;
  const landMass = Math.max(0, (continent + 0.075) * 3300);
  return landMass + regional * 260 + detail * 65 + ridge * Math.max(0, continent) * 850 + micro * 12;
}
function findStartingLocation() {
  let best = null;
  for (let lat = -72; lat <= 72; lat += 12) {
    for (let lon = -180; lon < 180; lon += 12) {
      const p = lat * Math.PI / 180, l = lon * Math.PI / 180;
      const direction = new Vector3(Math.cos(p) * Math.cos(l), Math.sin(p), Math.cos(p) * Math.sin(l));
      const elevation = heightAt(direction);
      if (!best || elevation > best.elevation) best = { direction, elevation };
    }
  }
  return best;
}
function terrainColor(height, slope) {
  if (height > 2300) return [0.76, 0.77, 0.74, 1];
  if (height > 1250) return [0.43, 0.43, 0.39, 1];
  if (slope > 0.72) return [0.38, 0.39, 0.35, 1];
  if (height < 120) return [0.64, 0.56, 0.37, 1];
  if (height < 650) return [0.20, 0.36, 0.18, 1];
  return [0.30, 0.37, 0.22, 1];
}
function disposeChunks() {
  for (const mesh of chunks.values()) mesh.dispose();
  chunks.clear();
}
function buildChunk(chunkX, chunkZ, basis) {
  const started = performance.now();
  const positions = [], indices = [], colors = [], normals = [], heights = [];
  const step = CHUNK_SIZE / CHUNK_SEGMENTS;
  const originX = chunkX * CHUNK_SIZE, originZ = chunkZ * CHUNK_SIZE;
  for (let z = 0; z <= CHUNK_SEGMENTS; z++) {
    for (let x = 0; x <= CHUNK_SEGMENTS; x++) {
      const localX = originX + x * step, localZ = originZ + z * step;
      const height = heightAt(directionAt(localX, localZ, basis));
      const curvatureDrop = (localX * localX + localZ * localZ) / (2 * WORLD_RADIUS);
      heights.push(height);
      positions.push(localX, height - anchorHeight - curvatureDrop, localZ);
      colors.push(0.25, 0.35, 0.2, 1);
    }
  }
  const row = CHUNK_SEGMENTS + 1;
  for (let z = 0; z < CHUNK_SEGMENTS; z++) {
    for (let x = 0; x < CHUNK_SEGMENTS; x++) {
      const a = z * row + x, b = a + row;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  VertexData.ComputeNormals(positions, indices, normals);
  for (let i = 0; i < heights.length; i++) {
    const color = terrainColor(heights[i], 1 - Math.abs(normals[i * 3 + 1]));
    colors[i * 4] = color[0]; colors[i * 4 + 1] = color[1];
    colors[i * 4 + 2] = color[2]; colors[i * 4 + 3] = 1;
  }
  const data = new VertexData();
  data.positions = positions; data.indices = indices; data.normals = normals; data.colors = colors;
  const mesh = new Mesh('surface-chunk-' + chunkX + '-' + chunkZ, scene);
  data.applyToMesh(mesh, true);
  mesh.material = terrainMaterial;
  mesh.isPickable = false;
  buildMilliseconds += performance.now() - started;
  return mesh;
}
function syncChunks(force = false) {
  const centerX = Math.floor(playerX / CHUNK_SIZE), centerZ = Math.floor(playerZ / CHUNK_SIZE);
  if (force) disposeChunks();
  const wanted = new Set(), basis = anchorBasis || basisFor(anchorDirection);
  for (let z = centerZ - VIEW_RADIUS; z <= centerZ + VIEW_RADIUS; z++) {
    for (let x = centerX - VIEW_RADIUS; x <= centerX + VIEW_RADIUS; x++) {
      const key = x + ',' + z;
      wanted.add(key);
      if (!chunks.has(key)) chunks.set(key, buildChunk(x, z, basis));
    }
  }
  for (const [key, mesh] of chunks) {
    if (!wanted.has(key)) { mesh.dispose(); chunks.delete(key); }
  }
}
function reanchorIfNeeded() {
  const shiftX = Math.trunc(playerX / CHUNK_SIZE) * CHUNK_SIZE;
  const shiftZ = Math.trunc(playerZ / CHUNK_SIZE) * CHUNK_SIZE;
  if (shiftX === 0 && shiftZ === 0) return;
  const previousDirection = anchorDirection;
  const previousBasis = anchorBasis || basisFor(previousDirection);
  const nextDirection = directionAt(shiftX, shiftZ, previousBasis, previousDirection);
  const rotationAxis = Vector3.Cross(previousDirection, nextDirection);
  const dot = Math.max(-1, Math.min(1, Vector3.Dot(previousDirection, nextDirection)));
  if (rotationAxis.lengthSquared() > 1e-12) {
    rotationAxis.normalize();
    const rotation = Quaternion.RotationAxis(rotationAxis, Math.acos(dot)).toRotationMatrix();
    anchorBasis = {
      east: Vector3.TransformNormal(previousBasis.east, rotation).normalize(),
      north: Vector3.TransformNormal(previousBasis.north, rotation).normalize()
    };
  } else {
    anchorBasis = previousBasis;
  }
  anchorDirection = nextDirection;
  anchorHeight = heightAt(anchorDirection);
  playerX -= shiftX; playerZ -= shiftZ;
  syncChunks(true);
}
function playerGroundHeight() {
  const distance = Math.hypot(playerX, playerZ);
  return heightAt(directionAt(playerX, playerZ)) - anchorHeight - distance * distance / (2 * WORLD_RADIUS);
}
function resetWorld() {
  worldSeed = (seedInput.value || 'CORE-SURFACE-BASELINE-01').trim().slice(0, 48) || 'CORE-SURFACE-BASELINE-01';
  seedInput.value = worldSeed;
  seed = seedNumber();
  const spawn = findStartingLocation();
  anchorDirection = spawn.direction; anchorBasis = basisFor(anchorDirection); anchorHeight = spawn.elevation;
  playerX = 0; playerZ = 0; buildMilliseconds = 0;
  syncChunks(true);
  avatar.position.set(0, 0.9, 0);
  camera.target.copyFrom(avatar.position);
  status.textContent = 'SURFACE ACTIVE · ' + worldSeed;
  stats.textContent = '25 streamed chunks · 64 m each · 32 × 32 terrain grid';
}
function updateAvatar(deltaSeconds) {
  let forward = 0, strafe = 0;
  if (keys.has('w') || keys.has('arrowup')) forward++;
  if (keys.has('s') || keys.has('arrowdown')) forward--;
  if (keys.has('d') || keys.has('arrowright')) strafe++;
  if (keys.has('a') || keys.has('arrowleft')) strafe--;
  if (!forward && !strafe) return;
  const length = Math.hypot(forward, strafe);
  forward /= length; strafe /= length;
  const heading = camera.alpha;
  playerX += (-Math.cos(heading) * forward - Math.sin(heading) * strafe) * MOVE_SPEED * deltaSeconds;
  playerZ += (-Math.sin(heading) * forward + Math.cos(heading) * strafe) * MOVE_SPEED * deltaSeconds;
  reanchorIfNeeded();
  syncChunks();
  avatar.position.x = playerX; avatar.position.z = playerZ;
  avatar.position.y = playerGroundHeight() + 0.9;
  camera.target.copyFrom(avatar.position);
}
window.addEventListener('keydown', event => {
  if (['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) {
    if (event.target === canvas || event.target === document.body) event.preventDefault();
    keys.add(event.key.toLowerCase());
  }
});
window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
canvas.addEventListener('click', () => canvas.focus());
document.getElementById('regenerate-world').addEventListener('click', resetWorld);

resetWorld();
let previousTime = performance.now(), frameCounter = 0, fpsElapsed = 0;
engine.runRenderLoop(() => {
  const now = performance.now(), delta = Math.min(0.05, (now - previousTime) / 1000);
  previousTime = now;
  updateAvatar(delta);
  scene.render();
  frameCounter++; fpsElapsed += delta;
  if (fpsElapsed >= 0.5) {
    const fps = Math.round(frameCounter / fpsElapsed);
    frameCounter = 0; fpsElapsed = 0;
    stats.textContent = fps + ' FPS · ' + chunks.size + ' chunks · ' +
      (chunks.size * CHUNK_SEGMENTS * CHUNK_SEGMENTS * 2).toLocaleString() +
      ' triangles · ' + buildMilliseconds.toFixed(1) + ' ms chunk build';
    buildMilliseconds = 0;
  }
});
window.addEventListener('resize', () => engine.resize());
window.addEventListener('beforeunload', () => { disposeChunks(); scene.dispose(); engine.dispose(); });
