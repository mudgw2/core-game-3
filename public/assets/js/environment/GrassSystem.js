import * as THREE from 'three';

/**
 * Chunk-streamed, GPU-animated grass.
 * Each blade is a five-segment tapered strip; per-blade data lives in
 * InstancedBufferGeometry attributes and wind deformation stays on the GPU.
 */
export class GrassSystem {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.chunks = new Map();
    this.time = 0;
    this.enabled = false;
    // Full-resolution grass belongs to the active terrain chunk only.\n    // 300k instances matches the supplied Three.js reference demo.\n    this.bladesPerChunk = 300000;\n    this.activeChunkKey = null;

    this.geometry = this.createBladeGeometry();
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide
    });

    this.material.onBeforeCompile = shader => {
      shader.uniforms.uGrassTime = { value: this.time };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uGrassTime;
          attribute vec3 aGrassOffset;
          attribute float aGrassHeight;
          attribute float aGrassWidth;
          attribute float aGrassPhase;
          attribute float aGrassYaw;
          attribute vec3 aGrassColor;
          attribute vec2 aGrassLean;
          attribute float aTip;
          varying vec3 vGrassColor;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float c = cos(aGrassYaw);
          float s = sin(aGrassYaw);
          vec2 bladeXZ = vec2(position.x * c - position.z * s,
                              position.x * s + position.z * c) * aGrassWidth;
          vec2 worldXZ = aGrassOffset.xz + bladeXZ;
          float gustA = sin(uGrassTime * 1.35 + dot(worldXZ, vec2(0.0041, 0.0033)) + aGrassPhase);
          float gustB = sin(uGrassTime * 0.72 + dot(worldXZ, vec2(-0.0027, 0.0052)) + aGrassPhase * 1.7);
          vec2 wind = vec2(gustA, gustB) * 0.20 + aGrassLean * 0.12;
          float bend = aTip * aTip;
          transformed.x = aGrassOffset.x + bladeXZ.x + wind.x * aGrassHeight * bend;
          transformed.z = aGrassOffset.z + bladeXZ.y + wind.y * aGrassHeight * bend;
          transformed.y = aGrassOffset.y + position.y * aGrassHeight;
          vGrassColor = aGrassColor;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= vGrassColor;`);
      this.shader = shader;
    };
    this.material.customProgramCacheKey = () => 'core-grass-segmented-instanced-wind-v2';
  }

  createBladeGeometry() {
    const geometry = new THREE.InstancedBufferGeometry();
    const positions = [];
    const tips = [];
    const indices = [];
    const segments = 5;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const width = 0.052 * Math.pow(1 - t, 0.82) + 0.0015;
      positions.push(-width, t, 0, width, t, 0);
      tips.push(t, t);
      if (i < segments) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1));
    geometry.setIndex(indices);
    geometry.instanceCount = 0;
    geometry.computeVertexNormals();
    return geometry;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
  }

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
    const baseX = chunkX * width;
    const baseZ = chunkZ * width;
    const hillLimit = this.terrain.parameters.hillHeightMetres;
    const palette = [
      new THREE.Color(0x496b32), new THREE.Color(0x5f813b),
      new THREE.Color(0x739348), new THREE.Color(0x879b55),
      new THREE.Color(0x3f602d)
    ];
    const count = this.bladesPerChunk;
    const columns = Math.ceil(Math.sqrt(count));
    const step = width / columns;
    const attributes = {
      offset: [], height: [], bladeWidth: [], phase: [], yaw: [],
      color: [], lean: []
    };

    for (let row = 0; row < columns; row++) {
      for (let col = 0; col < columns; col++) {
        const cell = row * columns + col;
        if (cell >= count) continue;
        const chance = this.hash(chunkX * 10000 + col, chunkZ * 10000 + row, 0x9e37);
        if (chance > 0.94) continue;

        const x = baseX + (col + 0.12 + this.hash(cell, chunkX, 0x1234) * 0.76) * step;
        const z = baseZ + (row + 0.12 + this.hash(cell, chunkZ, 0x5678) * 0.76) * step;
        const ground = this.terrain.sampleHeight(x, z);
        if (ground < 0.8 || ground > hillLimit * 1.35) continue;

        const slopeX = this.terrain.sampleHeight(x + 3, z) - this.terrain.sampleHeight(x - 3, z);
        const slopeZ = this.terrain.sampleHeight(x, z + 3) - this.terrain.sampleHeight(x, z - 3);
        if (Math.hypot(slopeX, slopeZ) > 18) continue;

        const curvature = (x * x + z * z) / (2 * this.terrain.planetRadiusMetres);
        const roll = this.hash(cell, chunkX + chunkZ, 0xabc1);
        const shade = 0.86 + this.hash(cell, chunkZ, 0x1111) * 0.28;
        const color = palette[Math.floor(roll * palette.length)].clone().multiplyScalar(shade);
        const leanAngle = this.hash(cell, chunkX, 0x71a2) * Math.PI * 2;
        const leanAmount = 0.08 + this.hash(cell, chunkZ, 0x82b3) * 0.16;

        attributes.offset.push(x - baseX, ground - curvature + 0.018, z - baseZ);
        attributes.height.push(0.72 + this.hash(cell, chunkZ, 0xdef2) * 0.9);
        attributes.bladeWidth.push(0.72 + this.hash(cell, chunkX, 0x7654) * 0.62);
        attributes.phase.push(this.hash(cell, chunkX + chunkZ, 0x3456) * Math.PI * 2);
        attributes.yaw.push(this.hash(cell, chunkZ, 0x7654) * Math.PI * 2);
        attributes.color.push(color.r, color.g, color.b);
        attributes.lean.push(Math.cos(leanAngle) * leanAmount, Math.sin(leanAngle) * leanAmount);
      }
    }

    const bladeCount = attributes.height.length;
    if (!bladeCount) return null;

    const geometry = this.geometry.clone();
    const addAttribute = (name, values, itemSize) => {
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), itemSize));
    };
    addAttribute('aGrassOffset', attributes.offset, 3);
    addAttribute('aGrassHeight', attributes.height, 1);
    addAttribute('aGrassWidth', attributes.bladeWidth, 1);
    addAttribute('aGrassPhase', attributes.phase, 1);
    addAttribute('aGrassYaw', attributes.yaw, 1);
    addAttribute('aGrassColor', attributes.color, 3);
    addAttribute('aGrassLean', attributes.lean, 2);
    geometry.instanceCount = bladeCount;

    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = 'CORE_Grass_' + key;
    mesh.position.set(baseX, 0, baseZ);
    // Each mesh is a streamed terrain tile; its geometry contains local
    // coordinates and can extend no farther than this tile plus blade height.
    mesh.frustumCulled = false;
    this.terrain.environmentGroup.add(mesh);
    this.chunks.set(key, mesh);
    return mesh;
  }

  setActiveChunk(chunkX, chunkZ) {\n    const key = chunkX + ',' + chunkZ;\n    if (this.activeChunkKey === key) {\n      if (!this.chunks.has(key) && this.terrain.chunks.has(key)) this.createChunk(chunkX, chunkZ);\n      return;\n    }\n    if (this.activeChunkKey) {\n      const [oldX, oldZ] = this.activeChunkKey.split(',').map(Number);\n      this.removeChunk(oldX, oldZ);\n    }\n    this.activeChunkKey = key;\n    if (this.terrain.chunks.has(key)) this.createChunk(chunkX, chunkZ);\n  }\n\n  removeChunk(chunkX, chunkZ) {
    const key = chunkX + ',' + chunkZ;
    const mesh = this.chunks.get(key);
    if (!mesh) return;
    this.terrain.environmentGroup?.remove(mesh);
    mesh.geometry.dispose();
    this.chunks.delete(key);
  }

  update(timeSeconds) {
    this.time = Number(timeSeconds) || 0;
    if (this.shader) this.shader.uniforms.uGrassTime.value = this.time;
  }

  dispose() {
    for (const mesh of this.chunks.values()) {
      this.terrain.environmentGroup?.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.clear();
    this.geometry.dispose();
    this.material.dispose();
    this.shader = null;
  }
}
