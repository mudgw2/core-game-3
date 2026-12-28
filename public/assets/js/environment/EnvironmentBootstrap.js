import {
  Engine, Scene, Color3, Color4, Vector3, HemisphericLight, DirectionalLight,
  ArcRotateCamera, Mesh, MeshBuilder, VertexData, StandardMaterial
} from '@babylonjs/core';

const canvas = document.getElementById('environment-canvas');
const status = document.getElementById('environment-status');
const stats = document.getElementById('environment-stats');
const seedInput = document.getElementById('world-seed');
const engine = new Engine(canvas, true, { powerPreference: 'high-performance', antialias: true });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.008, 0.014, 0.028, 1);

const camera = new ArcRotateCamera('planet-camera', -Math.PI * 0.72, Math.PI * 0.38, 275, Vector3.Zero(), scene);
camera.lowerRadiusLimit = 108;
camera.upperRadiusLimit = 650;
camera.wheelDeltaPercentage = 0.018;
camera.panningSensibility = 0;
camera.inertia = 0.78;
camera.attachControl(canvas, true);

const ambient = new HemisphericLight('planet-ambient', new Vector3(0.1, 1, 0.15), scene);
ambient.intensity = 0.62;
ambient.groundColor = new Color3(0.10, 0.12, 0.16);
const sun = new DirectionalLight('planet-sun', new Vector3(-0.55, -0.35, 0.72), scene);
sun.position = new Vector3(260, 180, -320);
sun.intensity = 1.65;

const terrainMaterial = new StandardMaterial('planet-terrain-material', scene);
terrainMaterial.diffuseColor = Color3.White();
terrainMaterial.specularColor = new Color3(0.025, 0.025, 0.025);
terrainMaterial.useVertexColors = true;
terrainMaterial.backFaceCulling = true;

const ocean = MeshBuilder.CreateSphere('planet-ocean', { diameter: 200, segments: 128 }, scene);
const oceanMaterial = new StandardMaterial('planet-ocean-material', scene);
oceanMaterial.diffuseColor = new Color3(0.025, 0.17, 0.29);
oceanMaterial.emissiveColor = new Color3(0.004, 0.025, 0.055);
oceanMaterial.specularColor = new Color3(0.22, 0.30, 0.38);
oceanMaterial.specularPower = 64;
ocean.material = oceanMaterial;
ocean.isPickable = false;

let worldSeed = (seedInput.value || 'CORE-PLANET-BASELINE-01').trim();
let planetMesh = null;
let lastBuildMs = 0;

function hash3(x, y, z, seed) {
  let h = Math.imul(x + seed, 374761393) ^ Math.imul(y - seed, 668265263) ^ Math.imul(z + seed * 3, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function noise3(x, y, z, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz, seed);
  const x00 = c(0,0,0) + (c(1,0,0) - c(0,0,0)) * fx;
  const x10 = c(0,1,0) + (c(1,1,0) - c(0,1,0)) * fx;
  const x01 = c(0,0,1) + (c(1,0,1) - c(0,0,1)) * fx;
  const x11 = c(0,1,1) + (c(1,1,1) - c(0,1,1)) * fx;
  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}
function fbm(x, y, z, seed, octaves = 4) {
  let sum = 0, amplitude = 0.5, norm = 0, frequency = 1;
  for (let i = 0; i < octaves; i++) {
    sum += (noise3(x * frequency, y * frequency, z * frequency, seed + i * 1013) - 0.5) * 2 * amplitude;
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
function surfaceHeight(nx, ny, nz, seed) {
  // Low-frequency spherical noise establishes continents without longitude seams.
  const warp = fbm(nx * 2.1 + 9, ny * 2.1 - 4, nz * 2.1 + 2, seed, 3);
  const continent = fbm(nx * 2.65 + warp * 0.55, ny * 2.65 + warp * 0.55, nz * 2.65 - warp * 0.55, seed + 41, 4);
  const regional = fbm(nx * 7.2, ny * 7.2, nz * 7.2, seed + 97, 4);
  const detail = fbm(nx * 22, ny * 22, nz * 22, seed + 193, 3);
  const land = continent - 0.035;
  if (land < 0) return -2.2 + land * 10 + regional * 1.2;
  const mountainField = fbm(nx * 5.1 + 14, ny * 5.1 - 7, nz * 5.1 + 3, seed + 307, 3);
  const ridge = Math.pow(Math.max(0, 1 - Math.abs(mountainField) * 1.7), 3);
  const uplift = Math.max(0, mountainField - 0.12) * 17;
  return 1.1 + land * 24 + regional * 3.6 + detail * 0.85 + ridge * Math.max(0, land) * 12 + uplift * Math.max(0, land);
}
function terrainColor(height, latitude, slopeHint) {
  const polar = Math.abs(latitude) > 1.18;
  if (height > 18 || polar && height > 5) return [0.78, 0.79, 0.76, 1];
  if (height > 12) return [0.43, 0.43, 0.39, 1];
  if (height < 2.0) return [0.68, 0.59, 0.39, 1];
  if (slopeHint > 0.76) return [0.38, 0.39, 0.35, 1];
  if (polar) return [0.57, 0.66, 0.66, 1];
  const green = Math.max(0, Math.min(1, (height - 2) / 11));
  return [0.17 + green * 0.08, 0.31 + green * 0.10, 0.16 + green * 0.025, 1];
}
function buildPlanet() {
  const started = performance.now();
  const seed = seedNumber();
  const longitudeSegments = 320;
  const latitudeSegments = 160;
  const positions = [], indices = [], colors = [], normals = [];
  for (let latIndex = 0; latIndex <= latitudeSegments; latIndex++) {
    const latitude = -Math.PI / 2 + (latIndex / latitudeSegments) * Math.PI;
    const cosLat = Math.cos(latitude), sinLat = Math.sin(latitude);
    for (let lonIndex = 0; lonIndex <= longitudeSegments; lonIndex++) {
      const longitude = (lonIndex / longitudeSegments) * Math.PI * 2;
      const nx = cosLat * Math.cos(longitude), ny = sinLat, nz = cosLat * Math.sin(longitude);
      const height = surfaceHeight(nx, ny, nz, seed);
      const radius = 100 + height;
      positions.push(nx * radius, ny * radius, nz * radius);
      const color = terrainColor(height, latitude, 0);
      colors.push(...color);
    }
  }
  const row = longitudeSegments + 1;
  for (let lat = 0; lat < latitudeSegments; lat++) {
    for (let lon = 0; lon < longitudeSegments; lon++) {
      const a = lat * row + lon, b = a + row;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  VertexData.ComputeNormals(positions, indices, normals);
  // Shade steep faces as rock without changing the underlying geographic elevation.
  for (let i = 0; i < positions.length / 3; i++) {
    const steepness = 1 - Math.abs(normals[i * 3] * positions[i * 3] / 100 + normals[i * 3 + 1] * positions[i * 3 + 1] / 100 + normals[i * 3 + 2] * positions[i * 3 + 2] / 100);
    if (steepness > 0.12 && positions[i * 3 + 1] > -95) {
      const blend = Math.min(0.65, steepness * 1.5);
      const base = i * 4;
      colors[base] = colors[base] * (1 - blend) + 0.39 * blend;
      colors[base + 1] = colors[base + 1] * (1 - blend) + 0.39 * blend;
      colors[base + 2] = colors[base + 2] * (1 - blend) + 0.36 * blend;
    }
  }
  const data = new VertexData();
  data.positions = positions; data.indices = indices; data.normals = normals; data.colors = colors;
  if (planetMesh) planetMesh.dispose();
  planetMesh = new Mesh('planet-geography-' + worldSeed, scene);
  data.applyToMesh(planetMesh, true);
  planetMesh.material = terrainMaterial;
  planetMesh.isPickable = false;
  planetMesh.metadata = { seed: worldSeed, longitudeSegments, latitudeSegments, vertices: positions.length / 3 };
  lastBuildMs = performance.now() - started;
  status.textContent = 'SPHERICAL GEOGRAPHY · SEED ' + worldSeed;
  stats.textContent = longitudeSegments.toLocaleString() + ' × ' + latitudeSegments.toLocaleString() +
    ' grid · ' + (positions.length / 3).toLocaleString() + ' vertices · built in ' + lastBuildMs.toFixed(0) + ' ms';
}
document.getElementById('regenerate-world').addEventListener('click', () => {
  worldSeed = (seedInput.value || 'CORE-PLANET-BASELINE-01').trim().slice(0, 48);
  seedInput.value = worldSeed;
  buildPlanet();
});
buildPlanet();
engine.runRenderLoop(() => scene.render());
window.addEventListener('resize', () => engine.resize());
window.addEventListener('beforeunload', () => { scene.dispose(); engine.dispose(); });
