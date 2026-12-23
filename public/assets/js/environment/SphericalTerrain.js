import * as THREE from 'three';

/**
 * Deterministic streamed terrain. All coordinates are world metres; chunks
 * sample the same world-space height function so neighbouring edges match.
 */
export class SphericalTerrainGenerator {
  constructor(scene) {
    this.scene = scene;
    this.mesh = null;
    this.environmentGroup = null;
    this.terrainGeometry = null;
    this.terrainMaterial = null;
    this.referenceGroup = null;
    this.metrics = null;
    this.chunks = new Map();
    this.chunkWidth = 600;
    this.chunkRadius = 1;
    this.segments = 108;
    this.seed = 0;
    this.seedText = '';
    this.sampleHeight = () => 0;
    this.groundHeightAt = () => 0;
    this.wireframe = false;
  }

  hash(text) {
    let value = 2166136261;
    for (const char of String(text)) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
    return value >>> 0;
  }

  noise(x, z, seed) {
    const a = Math.sin(x * .019 + seed * .000013) * Math.cos(z * .016 - seed * .000021);
    const b = Math.sin((x + z) * .043 + seed * .000007) * .32;
    const c = Math.cos(x * .071 - z * .052 + seed * .000011) * .13;
    return a * 13 + b * 7 + c * 3;
  }

  disposeCurrent() {
    if (this.environmentGroup) {
      this.scene.remove(this.environmentGroup);
      this.environmentGroup.traverse(object => object.geometry?.dispose());
    }
    this.terrainMaterial?.dispose();
    if (this.referenceGroup) {
      this.referenceGroup.traverse(object => {
        if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
        else if (object.material && object.material !== this.terrainMaterial) object.material.dispose();
      });
    }
    this.chunks.clear();
    this.mesh = null;
    this.environmentGroup = null;
    this.terrainGeometry = null;
    this.terrainMaterial = null;
    this.referenceGroup = null;
    this.centerChunkX = null;
    this.centerChunkZ = null;
  }

  createChunk(chunkX, chunkZ) {
    const segments = this.segments;
    const width = this.chunkWidth;
    const half = width / 2;
    const positions = new Float32Array((segments + 1) * (segments + 1) * 3);
    const colors = new Float32Array(positions.length);
    const indices = [];
    let minElevation = Infinity;
    let maxElevation = -Infinity;
    const low = new THREE.Color(0x647b59);
    const mid = new THREE.Color(0x8c8968);
    const high = new THREE.Color(0xb0aaa0);
    const color = new THREE.Color();

    for (let row = 0; row <= segments; row++) {
      const localZ = -half + row / segments * width;
      const worldZ = chunkZ * width + localZ;
      for (let col = 0; col <= segments; col++) {
        const localX = -half + col / segments * width;
        const worldX = chunkX * width + localX;
        const index = row * (segments + 1) + col;
        const y = this.sampleHeight(worldX, worldZ);
        positions[index * 3] = localX;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = localZ;
        if (y < 2) color.copy(low);
        else if (y < 12) color.copy(low).lerp(mid, (y - 2) / 10);
        else color.copy(mid).lerp(high, THREE.MathUtils.clamp((y - 12) / 12, 0, 1));
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
        minElevation = Math.min(minElevation, y);
        maxElevation = Math.max(maxElevation, y);
      }
    }

    for (let row = 0; row < segments; row++) {
      for (let col = 0; col < segments; col++) {
        const a = row * (segments + 1) + col;
        const b = a + 1;
        const c = a + segments + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const terrain = new THREE.Mesh(geometry, this.terrainMaterial);
    terrain.name = chunkX === 0 && chunkZ === 0 ? 'CORE_Terrain' : 'CORE_Terrain_' + chunkX + '_' + chunkZ;
    terrain.position.set(chunkX * width, 0, chunkZ * width);
    terrain.receiveShadow = true;
    terrain.castShadow = true;
    this.environmentGroup.add(terrain);
    this.chunks.set(chunkX + ',' + chunkZ, { mesh: terrain, geometry, minElevation, maxElevation });
    if (!this.terrainGeometry) this.terrainGeometry = geometry;
  }

  updateStreaming(worldX, worldZ) {
    if (!this.environmentGroup || !this.terrainMaterial) return;
    const centerX = Math.floor(worldX / this.chunkWidth);
    const centerZ = Math.floor(worldZ / this.chunkWidth);
    if (centerX === this.centerChunkX && centerZ === this.centerChunkZ) return false;
    this.centerChunkX = centerX;
    this.centerChunkZ = centerZ;
    const required = new Set();

    for (let z = centerZ - this.chunkRadius; z <= centerZ + this.chunkRadius; z++) {
      for (let x = centerX - this.chunkRadius; x <= centerX + this.chunkRadius; x++) {
        const key = x + ',' + z;
        required.add(key);
        if (!this.chunks.has(key)) this.createChunk(x, z);
      }
    }

    for (const [key, chunk] of this.chunks) {
      if (required.has(key)) continue;
      this.environmentGroup.remove(chunk.mesh);
      chunk.geometry.dispose();
      this.chunks.delete(key);
    }

    this.terrainGeometry = this.chunks.values().next().value?.geometry ?? null;
    if (this.metrics) {
      this.metrics.loadedChunks = this.chunks.size;
      this.metrics.loadedWidthMetres = (this.chunkRadius * 2 + 1) * this.chunkWidth;
      this.metrics.vertices = this.chunks.size * (this.segments + 1) ** 2;
      this.metrics.triangles = this.chunks.size * this.segments * this.segments * 2;
      this.metrics.minElevation = Math.min(...Array.from(this.chunks.values(), chunk => chunk.minElevation));
      this.metrics.maxElevation = Math.max(...Array.from(this.chunks.values(), chunk => chunk.maxElevation));
    }
    return true;
  }

  generate({ worldData, detail = 5, wireframe = false } = {}) {
    const world = worldData?.world;
    const geography = worldData?.geography;
    const definition = worldData?.terrain;
    if (!world || !geography || !definition) throw new Error('World, geography, and terrain records are required.');
    const seedText = String(definition.world?.terrain_seed ?? '');
    if (!seedText) throw new Error('Authoritative terrain seed is missing.');
    const planetRadiusKm = Number(definition.world?.radius_km ?? geography.planet?.radius_km ?? 0);
    if (!(planetRadiusKm > 0)) throw new Error('Authoritative planetary radius is invalid.');

    const detailLevel = THREE.MathUtils.clamp(Math.round(Number(detail) || 5), 2, 8);
    this.segments = 48 + detailLevel * 12;
    this.seedText = seedText;
    this.seed = this.hash(seedText);
    this.wireframe = Boolean(wireframe);
    this.sampleHeight = (x, z) => {
      const broad = this.noise(x * .72, z * .72, this.seed);
      const ridge = Math.max(0, Math.abs(this.noise(x * 1.6, z * 1.6, this.seed + 71)) - 5);
      return broad + ridge * .55;
    };
    this.groundHeightAt = (x, z) => this.sampleHeight(Number(x) || 0, Number(z) || 0);

    this.disposeCurrent();
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1, metalness: 0, flatShading: true, wireframe: this.wireframe
    });
    const group = new THREE.Group();
    group.name = 'CORE_Environment';
    this.environmentGroup = group;
    this.mesh = group;
    this.scene.add(group);

    const beacon = new THREE.Group();
    beacon.name = 'CORE_Scale_Reference_Beacon';
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9c4c0, metalness: .65, roughness: .32 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xa85a16, emissiveIntensity: 1.6 });
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, .5, 8), metal);
    foot.position.y = .25;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.22, .3, 4, 8), metal);
    pole.position.y = 2.5;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.7, 10, 8), glow);
    lamp.position.y = 4.85;
    beacon.add(foot, pole, lamp);
    beacon.position.y = this.sampleHeight(0, 0);
    group.add(beacon);
    this.referenceGroup = beacon;

    this.metrics = {
      vertices: 0,
      triangles: 0,
      segments: this.segments,
      detailLevel,
      minElevation: 0,
      maxElevation: 0,
      planetRadiusKm,
      playableWidthMetres: this.chunkWidth * (this.chunkRadius * 2 + 1),
      chunkWidthMetres: this.chunkWidth,
      loadedWidthMetres: 0,
      loadedChunks: 0,
      referenceMarkerHeight: 5.55,
      unit: 'metre',
      seed: seedText,
      model: 'streamed_world_space_terrain'
    };
    this.updateStreaming(0, 0);
    return this.metrics;
  }

  setWireframe(enabled) {
    this.wireframe = Boolean(enabled);
    if (this.terrainMaterial) this.terrainMaterial.wireframe = this.wireframe;
  }

  dispose() {
    this.disposeCurrent();
  }
}
