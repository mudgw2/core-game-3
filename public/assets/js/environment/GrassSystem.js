import * as THREE from 'three';

/**
 * Deterministic, chunk-streamed grass for suitable terrestrial worlds.
 * Each chunk owns one InstancedMesh; blades are generated from the
 * authoritative terrain seed and world coordinates.
 */
export class GrassSystem {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.chunks = new Map();
    this.time = 0;
    this.enabled = false;
    this.bladesPerChunk = 1450;
    this.geometry = new THREE.BufferGeometry();
    // Two crossed, tapered cards form a readable blade from every approach.
    const positions = [
      0,0,0,  -0.055,0.52,0,  0,1,0,
      0,0,0,   0,1,0,          0.055,0.52,0,
      0,0,0,   0,0.52,-0.055,  0,1,0,
      0,0,0,   0,1,0,          0,0.52,0.055
    ];
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.geometry.computeVertexNormals();
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: false, roughness: 0.92, metalness: 0,
      side: THREE.DoubleSide
    });
    this.material.onBeforeCompile = shader => {
      shader.uniforms.uGrassTime = { value: this.time };
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\nuniform float uGrassTime;'
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec2 grassWorld = instanceMatrix[3].xz;
         #else
           vec2 grassWorld = vec2(0.0);
         #endif
         float grassPhase = dot(grassWorld, vec2(0.013, 0.017));
         transformed.x += sin(uGrassTime * 1.35 + grassPhase) * transformed.y * 0.075;
         transformed.z += cos(uGrassTime * 1.08 + grassPhase * 1.31) * transformed.y * 0.045;`
      );
      this.shader = shader;
    };
    this.material.customProgramCacheKey = () => 'core-instanced-grass-wind-v1';
  }

  setEnabled(enabled) { this.enabled = Boolean(enabled); }

  hash(x, z, salt = 0) {
    let value = (this.terrain.seed ^ Math.imul(x | 0, 0x1f123bb5) ^
      Math.imul(z | 0, 0x5f356495) ^ salt) >>> 0;
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
  }

  createChunk(chunkX, chunkZ) {
    const key = chunkX + ',' + chunkZ;
    if (!this.enabled || this.chunks.has(key)) return null;
    const width = this.terrain.chunkWidth;
    const baseX = chunkX * width, baseZ = chunkZ * width;
    const candidates = [];
    const palette = [
      new THREE.Color(0x506f36), new THREE.Color(0x668744),
      new THREE.Color(0x78934b), new THREE.Color(0x8b9a58),
      new THREE.Color(0x405e32)
    ];
    const hillLimit = this.terrain.parameters.hillHeightMetres;
    const step = Math.sqrt((width * width) / this.bladesPerChunk);
    const columns = Math.ceil(width / step);
    for (let row = 0; row < columns; row++) {
      for (let col = 0; col < columns; col++) {
        const cell = row * columns + col;
        if (this.hash(chunkX * 10000 + col, chunkZ * 10000 + row, 0x9e37) > 0.92) continue;
        const x = baseX + (col + this.hash(cell, chunkX, 0x1234)) * step;
        const z = baseZ + (row + this.hash(cell, chunkZ, 0x5678)) * step;
        const height = this.terrain.sampleHeight(x, z);
        if (height < 0.8 || height > hillLimit * 1.35) continue;
        const slopeX = this.terrain.sampleHeight(x + 3, z) - this.terrain.sampleHeight(x - 3, z);
        const slopeZ = this.terrain.sampleHeight(x, z + 3) - this.terrain.sampleHeight(x, z - 3);
        if (Math.hypot(slopeX, slopeZ) > 18) continue;
        const roll = this.hash(cell, chunkX + chunkZ, 0xabc1);
        const scale = 0.62 + this.hash(cell, chunkZ, 0xdef2) * 0.82;
        const yaw = this.hash(cell, chunkX, 0x7654) * Math.PI * 2;
        const color = palette[Math.floor(roll * palette.length)].clone();
        color.multiplyScalar(0.88 + this.hash(cell, chunkZ, 0x1111) * 0.24);
        candidates.push({ x, z, height, scale, yaw, color });
      }
    }
    if (!candidates.length) return null;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, candidates.length);
    mesh.name = 'CORE_Grass_' + key;
    mesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    candidates.forEach((blade, index) => {
      const curvature = (blade.x * blade.x + blade.z * blade.z) / (2 * this.terrain.planetRadiusMetres);
      dummy.position.set(blade.x - baseX, blade.height - curvature + 0.015, blade.z - baseZ);
      dummy.rotation.set(0, blade.yaw, 0);
      dummy.scale.set(blade.scale * 0.9, blade.scale * (2.2 + blade.scale * 1.15), blade.scale * 0.9);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, blade.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.position.set(baseX, 0, baseZ);
    this.terrain.environmentGroup.add(mesh);
    this.chunks.set(key, mesh);
    return mesh;
  }

  removeChunk(chunkX, chunkZ) {
    const key = chunkX + ',' + chunkZ;
    const mesh = this.chunks.get(key);
    if (!mesh) return;
    this.terrain.environmentGroup?.remove(mesh);
    this.chunks.delete(key);
  }

  update(timeSeconds) {
    this.time = Number(timeSeconds) || 0;
    if (this.shader) this.shader.uniforms.uGrassTime.value = this.time;
    if (this.material.userData.shader) this.material.userData.shader.uniforms.uGrassTime.value = this.time;
  }

  dispose() {
    for (const mesh of this.chunks.values()) this.terrain.environmentGroup?.remove(mesh);
    this.chunks.clear();
    this.geometry.dispose();
    this.material.dispose();
    this.shader = null;
  }
}
