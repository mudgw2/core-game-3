import { Engine, Scene, Color3, Vector3, HemisphericLight, DirectionalLight, UniversalCamera, Mesh, MeshBuilder, VertexData, StandardMaterial, Color4 } from '@babylonjs/core';

const canvas = document.getElementById('environment-canvas');
const status = document.getElementById('environment-status');
const stats = document.getElementById('environment-stats');
const seedInput = document.getElementById('world-seed');
const engine = new Engine(canvas, true, { powerPreference: 'high-performance' });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.48, 0.68, 0.82, 1);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogDensity = 0.0017;
scene.fogColor = new Color3(0.48, 0.68, 0.82);

const camera = new UniversalCamera('player-camera', new Vector3(0, 15, -24), scene);
camera.setTarget(new Vector3(0, 5, 0));
camera.speed = 0.55;
camera.inertia = 0.72;
camera.angularSensibility = 3200;
camera.minZ = 0.15;
camera.keysUp.push(87); camera.keysDown.push(83); camera.keysLeft.push(65); camera.keysRight.push(68);
camera.keysUpward.push(32); camera.keysDownward.push(16);
camera.attachControl(canvas, true);
const skyLight = new HemisphericLight('sky-fill', new Vector3(0.15, 1, 0.1), scene);
skyLight.intensity = 0.82;
skyLight.groundColor = new Color3(0.22, 0.25, 0.20);
const sun = new DirectionalLight('sun', new Vector3(-0.45, -1, 0.35), scene);
sun.position = new Vector3(100, 150, -80);
sun.intensity = 1.05;

const terrainMaterial = new StandardMaterial('terrain-flat-material', scene);
terrainMaterial.diffuseColor = Color3.White();
terrainMaterial.specularColor = new Color3(0.03, 0.03, 0.03);
terrainMaterial.useVertexColors = true;
terrainMaterial.backFaceCulling = false;

const water = MeshBuilder.CreateGround('water-plane', { width: 900, height: 900, subdivisions: 1 }, scene);
water.position.y = 1.1;
const waterMaterial = new StandardMaterial('water-material', scene);
waterMaterial.diffuseColor = new Color3(0.12, 0.34, 0.43);
waterMaterial.emissiveColor = new Color3(0.025, 0.075, 0.10);
waterMaterial.alpha = 0.78;
water.material = waterMaterial;

const CHUNK_SIZE = 64, VIEW_RADIUS = 2, SKIRT_DEPTH = 4;
const chunks = new Map();
let worldSeed = seedInput.value || 'CORE-LOWPOLY-01';
let lastChunkX = 999999, lastChunkZ = 999999, lastStats = 0;

function hash2(x, z) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function noise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash2(ix + seed, iz - seed), b = hash2(ix + 1 + seed, iz - seed);
  const c = hash2(ix + seed, iz + 1 - seed), d = hash2(ix + 1 + seed, iz + 1 - seed);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}
function seedNumber() {
  let h = 2166136261;
  for (const c of worldSeed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function heightAt(x, z) {
  const s = seedNumber();
  const broad = (noise((x + 3100) / 155, (z - 2700) / 155, s) - 0.5) * 27;
  const hills = (noise((x - 900) / 48, (z + 500) / 48, s) - 0.5) * 12;
  const detail = (noise((x + 80) / 17, (z - 40) / 17, s) - 0.5) * 2.2;
  const ridge = Math.max(0, noise((x - 400) / 95, (z + 1200) / 95, s) - 0.61) * 35;
  return Math.max(-2.5, 7 + broad + hills + detail + ridge);
}
function colorFor(height, slope) {
  if (height < 3) return [0.69, 0.63, 0.43, 1];
  if (slope > 0.72) return [0.43, 0.43, 0.39, 1];
  if (height > 29) return [0.72, 0.72, 0.67, 1];
  if (height > 21) return [0.48, 0.49, 0.40, 1];
  const v = Math.max(0, Math.min(1, (height - 4) / 25));
  return [0.20 + v * 0.08, 0.36 + v * 0.10, 0.19 + v * 0.025, 1];
}
function makeChunk(cx, cz, segments) {
  const key = cx + ':' + cz, previous = chunks.get(key);
  if (previous) { previous.dispose(); chunks.delete(key); }
  const side = segments + 1, positions = [], indices = [], normals = [], colors = [];
  for (let z = 0; z <= segments; z++) for (let x = 0; x <= segments; x++) {
    const wx = cx * CHUNK_SIZE + x / segments * CHUNK_SIZE;
    const wz = cz * CHUNK_SIZE + z / segments * CHUNK_SIZE;
    positions.push(x / segments * CHUNK_SIZE, heightAt(wx, wz), z / segments * CHUNK_SIZE);
  }
  for (let z = 0; z < segments; z++) for (let x = 0; x < segments; x++) {
    const a = z * side + x, b = a + 1, c = a + side, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const perimeter = [];
  for (let x = 0; x <= segments; x++) perimeter.push(x);
  for (let z = 1; z <= segments; z++) perimeter.push(z * side + segments);
  for (let x = segments - 1; x >= 0; x--) perimeter.push(segments * side + x);
  for (let z = segments - 1; z > 0; z--) perimeter.push(z * side);
  const skirtStart = positions.length / 3;
  for (const i of perimeter) positions.push(positions[i * 3], positions[i * 3 + 1] - SKIRT_DEPTH, positions[i * 3 + 2]);
  for (let i = 0; i < perimeter.length; i++) {
    const a = perimeter[i], b = perimeter[(i + 1) % perimeter.length];
    const sa = skirtStart + i, sb = skirtStart + (i + 1) % perimeter.length;
    indices.push(a, sa, b, b, sa, sb);
  }
  VertexData.ComputeNormals(positions, indices, normals);
  for (let i = 0; i < positions.length / 3; i++) {
    const slope = 1 - Math.abs(normals[i * 3 + 1] || 0);
    colors.push(...colorFor(positions[i * 3 + 1], slope));
  }
  const data = new VertexData();
  data.positions = positions; data.indices = indices; data.normals = normals; data.colors = colors;
  const mesh = new Mesh('terrain-' + key, scene);
  data.applyToMesh(mesh, true);
  mesh.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
  mesh.material = terrainMaterial; mesh.isPickable = false;
  mesh.convertToFlatShadedMesh();
  mesh.metadata = { segments };
  chunks.set(key, mesh);
}
function lodFor(cx, cz) {
  const dx = cx * CHUNK_SIZE + CHUNK_SIZE / 2 - camera.position.x;
  const dz = cz * CHUNK_SIZE + CHUNK_SIZE / 2 - camera.position.z;
  const distance = Math.hypot(dx, dz);
  return distance < 95 ? 40 : distance < 175 ? 24 : 12;
}
function stream(force = false) {
  const pcx = Math.floor(camera.position.x / CHUNK_SIZE), pcz = Math.floor(camera.position.z / CHUNK_SIZE);
  if (!force && pcx === lastChunkX && pcz === lastChunkZ) return;
  lastChunkX = pcx; lastChunkZ = pcz;
  const wanted = new Set();
  for (let z = -VIEW_RADIUS; z <= VIEW_RADIUS; z++) for (let x = -VIEW_RADIUS; x <= VIEW_RADIUS; x++) {
    const cx = pcx + x, cz = pcz + z, key = cx + ':' + cz, lod = lodFor(cx, cz);
    wanted.add(key);
    const current = chunks.get(key);
    if (!current || current.metadata.segments !== lod) makeChunk(cx, cz, lod);
  }
  for (const [key, mesh] of chunks) if (!wanted.has(key)) { mesh.dispose(); chunks.delete(key); }
  status.textContent = 'STREAMING · ' + chunks.size + ' CHUNKS · SEEDED WORLD';
}
document.getElementById('regenerate-world').addEventListener('click', () => {
  worldSeed = (seedInput.value || 'CORE-LOWPOLY-01').trim().slice(0, 48);
  for (const mesh of chunks.values()) mesh.dispose();
  chunks.clear(); lastChunkX = 999999; stream(true);
});
scene.onBeforeRenderObservable.add(() => {
  stream();
  if (performance.now() - lastStats > 500) {
    const tris = [...chunks.values()].reduce((sum, mesh) => sum + mesh.getTotalIndices() / 3, 0);
    stats.textContent = chunks.size + ' chunks · ' + Math.round(tris).toLocaleString() + ' triangles · ' + engine.getFps().toFixed(0) + ' FPS';
    lastStats = performance.now();
  }
});
stream(true);
engine.runRenderLoop(() => scene.render());
window.addEventListener('resize', () => engine.resize());
window.addEventListener('beforeunload', () => { scene.dispose(); engine.dispose(); });
