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
    this.loadProgress = 0;
    // Full-resolution grass belongs to the active terrain chunk only.
    // 300k instances matches the supplied Three.js reference demo.
    this.bladesPerChunk = 150000;
    this.grassWantedKeys = new Set();
    this.activeChunkKey = null;

    this.geometry = this.createBladeGeometry();
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide
    });

    this.material.onBeforeCompile = shader => {
      shader.uniforms.uGrassTime = { value: this.time };
      shader.uniforms.uGrassRange = {
        value: this.terrain.chunkWidth * (11 / 12)
      };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uGrassTime;
          uniform float uGrassRange;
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
          vec3 grassWorld = (modelMatrix * vec4(aGrassOffset, 1.0)).xyz;
          float grassDistance = distance(grassWorld, cameraPosition);
          float grassFade = 1.0 - smoothstep(
            uGrassRange * (9.0 / 11.0), uGrassRange, grassDistance
          );
          float bend = aTip * aTip;
          transformed.x = aGrassOffset.x + (bladeXZ.x + wind.x * aGrassHeight * bend) * grassFade;
          transformed.z = aGrassOffset.z + (bladeXZ.y + wind.y * aGrassHeight * bend) * grassFade;
          transformed.y = aGrassOffset.y + position.y * aGrassHeight * grassFade;
          vGrassColor = aGrassColor;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= vGrassColor;`);
      this.shader = shader;
    };
    this.material.customProgramCacheKey = () => 'core-grass-seamless-neighbor-fade-v4';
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

  queueGrassBatch(callback) {
    this.grassWorkQueue ??= [];
    this.grassWorkQueue.push(callback);
    if (this.grassWorkFrame != null) return;

    const pump = () => {
      this.grassWorkFrame = null;
      const queue = this.grassWorkQueue;
      const deadline = performance.now() + 3;
      const initialCount = queue.length;
      let processed = 0;

      // Each queued chunk gets at most one turn in this frame.
      while (queue.length && processed < initialCount) {
        const next = queue.shift();
        next();
        processed++;
        if (performance.now() >= deadline) break;
      }

      if (queue.length && this.grassWorkFrame == null) {
        this.grassWorkFrame = requestAnimationFrame(pump);
      }
    };

    this.grassWorkFrame = requestAnimationFrame(pump);
  }

  createChunk(chunkX, chunkZ) {
    const key = chunkX + ',' + chunkZ;
    if (!this.enabled || !this.grassWantedKeys.has(key) ||
        this.chunks.has(key) || this.pendingChunks?.has(key)) return null;

    const terrainChunk = this.terrain.chunks.get(key);
    if (!terrainChunk) return null;

    const width = this.terrain.chunkWidth;
    const half = width * 0.5;
    const segments = terrainChunk.terrainSegments;
    const position = terrainChunk.geometry.getAttribute('position');
    const terrainColor = terrainChunk.geometry.getAttribute('color');
    if (!position || !terrainColor || !segments) return null;

    // Sample the already-built terrain mesh instead of evaluating the full
    // procedural noise stack five times for every grass candidate.
    const sampleTerrain = (localX, localZ) => {
      const gx = THREE.MathUtils.clamp((localX + half) / width * segments, 0, segments);
      const gz = THREE.MathUtils.clamp((localZ + half) / width * segments, 0, segments);
      const x0 = Math.min(segments - 1, Math.floor(gx));
      const z0 = Math.min(segments - 1, Math.floor(gz));
      const tx = gx - x0, tz = gz - z0;
      const i00 = z0 * (segments + 1) + x0;
      const i10 = i00 + 1;
      const i01 = i00 + segments + 1;
      const i11 = i01 + 1;
      const read = (attribute, index, component) => component === 0
        ? attribute.getX(index)
        : component === 1 ? attribute.getY(index) : attribute.getZ(index);
      const blend = (attribute, component) => {
        const a = THREE.MathUtils.lerp(read(attribute, i00, component), read(attribute, i10, component), tx);
        const b = THREE.MathUtils.lerp(read(attribute, i01, component), read(attribute, i11, component), tx);
        return THREE.MathUtils.lerp(a, b, tz);
      };
      const y = blend(position, 1);
      const r = blend(terrainColor, 0);
      const g = blend(terrainColor, 1);
      const b = blend(terrainColor, 2);
      return { y, green: g > r * 1.08 && g > b * 1.05 };
    };

    const count = this.bladesPerChunk;
    const columns = Math.ceil(Math.sqrt(count));
    const step = width / columns;
    const capacity = count;
    const attributes = {
      offset: new Float32Array(capacity * 3),
      height: new Float32Array(capacity),
      bladeWidth: new Float32Array(capacity),
      phase: new Float32Array(capacity),
      yaw: new Float32Array(capacity),
      color: new Float32Array(capacity * 3),
      lean: new Float32Array(capacity * 2)
    };
    const palette = [0x496b32, 0x5f813b, 0x739348, 0x879b55, 0x3f602d].map(value => new THREE.Color(value));
    const job = { cancelled: false, cursor: 0, bladeCount: 0, attributes };
    if (this.activeChunkKey === key) this.loadProgress = 0;
    this.pendingChunks ??= new Map();
    this.pendingChunks.set(key, job);

    const processBatch = () => {
      if (job.cancelled || this.pendingChunks.get(key) !== job ||
          !this.grassWantedKeys.has(key)) return;
      const stop = Math.min(count, job.cursor + 1500);
      for (; job.cursor < stop; job.cursor++) {
        const cell = job.cursor;
        const row = Math.floor(cell / columns);
        const col = cell - row * columns;
        const x = (col + 0.12 + this.hash(cell, chunkX, 0x1234) * 0.76) * step;
        const z = (row + 0.12 + this.hash(cell, chunkZ, 0x5678) * 0.76) * step;
        const sample = sampleTerrain(x - half, z - half);
        // Terrain positions include planetary curvature. Undo it to
        // recover elevation relative to sea level for biome eligibility.
        const sampleWorldX = chunkX * width + x - half;
        const sampleWorldZ = chunkZ * width + z - half;
        const rawElevation = sample.y
          + (sampleWorldX * sampleWorldX + sampleWorldZ * sampleWorldZ)
            / (2 * this.terrain.planetRadiusMetres);

        // The terrain generator reserves elevations below 3m for
        // water, beach and the shoreline transition.
        if (rawElevation < 3 || !sample.green) continue;

        const worldX = chunkX * width + x - half;
        const worldZ = chunkZ * width + z - half;
        const curvature = (worldX * worldX + worldZ * worldZ) / (2 * this.terrain.planetRadiusMetres);
        const index = job.bladeCount++;
        const roll = this.hash(cell, chunkX + chunkZ, 0xabc1);
        const shade = 0.86 + this.hash(cell, chunkZ, 0x1111) * 0.28;
        const bladeColor = palette[Math.floor(roll * palette.length)];
        const offset = index * 3;
        const lean = index * 2;
        const leanAngle = this.hash(cell, chunkX, 0x71a2) * Math.PI * 2;
        const leanAmount = 0.08 + this.hash(cell, chunkZ, 0x82b3) * 0.16;

        attributes.offset[offset] = x;
        attributes.offset[offset + 1] = sample.y + curvature + 0.018;
        attributes.offset[offset + 2] = z;
        attributes.height[index] = 0.72 + this.hash(cell, chunkZ, 0xdef2) * 0.9;
        attributes.bladeWidth[index] = 0.72 + this.hash(cell, chunkX, 0x7654) * 0.62;
        attributes.phase[index] = this.hash(cell, chunkX + chunkZ, 0x3456) * Math.PI * 2;
        attributes.yaw[index] = this.hash(cell, chunkZ, 0x7654) * Math.PI * 2;
        attributes.color[offset] = bladeColor.r * shade;
        attributes.color[offset + 1] = bladeColor.g * shade;
        attributes.color[offset + 2] = bladeColor.b * shade;
        attributes.lean[lean] = Math.cos(leanAngle) * leanAmount;
        attributes.lean[lean + 1] = Math.sin(leanAngle) * leanAmount;
      }

      if (this.activeChunkKey === key) {
        this.loadProgress = Math.min(0.99, job.cursor / Math.max(1, count));
      }

      if (job.cursor < count) {
        this.queueGrassBatch(processBatch);
        return;
      }

      this.pendingChunks.delete(key);
      if (job.cancelled || !this.grassWantedKeys.has(key)) return;
      if (!job.bladeCount) {
        this.chunks.set(key, null);
        if (this.activeChunkKey === key) this.loadProgress = 1;
        return;
      }
      const bladeCount = job.bladeCount;
      const geometry = this.geometry.clone();
      const addAttribute = (name, values, itemSize, used) => {
        geometry.setAttribute(name, new THREE.InstancedBufferAttribute(values.subarray(0, used), itemSize));
      };
      addAttribute('aGrassOffset', attributes.offset, 3, bladeCount * 3);
      addAttribute('aGrassHeight', attributes.height, 1, bladeCount);
      addAttribute('aGrassWidth', attributes.bladeWidth, 1, bladeCount);
      addAttribute('aGrassPhase', attributes.phase, 1, bladeCount);
      addAttribute('aGrassYaw', attributes.yaw, 1, bladeCount);
      addAttribute('aGrassColor', attributes.color, 3, bladeCount * 3);
      addAttribute('aGrassLean', attributes.lean, 2, bladeCount * 2);
      geometry.instanceCount = bladeCount;

      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.name = 'CORE_Grass_' + key;
      mesh.position.set(chunkX * width - half, 0, chunkZ * width - half);
      mesh.frustumCulled = false;
      this.terrain.environmentGroup.add(mesh);
      this.chunks.set(key, mesh);
      if (this.activeChunkKey === key) this.loadProgress = 1;
    };

    this.queueGrassBatch(processBatch);
    return null;
  }
  setActiveChunk(chunkX, chunkZ) {
    if (!this.enabled) return;

    const key = chunkX + ',' + chunkZ;
    if (this.activeChunkKey !== key) {
      this.activeChunkKey = key;
      this.loadProgress = this.chunks.has(key) ? 1 : 0;

      const wanted = new Set();
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          wanted.add((chunkX + dx) + ',' + (chunkZ + dz));
        }
      }

      this.grassWantedKeys = wanted;
      const existing = new Set([
        ...this.chunks.keys(),
        ...(this.pendingChunks?.keys() ?? [])
      ]);

      for (const oldKey of existing) {
        if (!wanted.has(oldKey)) {
          const [x, z] = oldKey.split(',').map(Number);
          this.removeChunk(x, z);
        }
      }
    }

    // Prioritize the player's chunk, then cardinal and diagonal neighbors.
    const offsets = [];
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        offsets.push([dx, dz]);
      }
    }
    offsets.sort((a, b) =>
      (a[0] * a[0] + a[1] * a[1]) -
      (b[0] * b[0] + b[1] * b[1])
    );
    for (const [dx, dz] of offsets) {
      const x = chunkX + dx, z = chunkZ + dz;
      const candidate = x + ',' + z;
      if (!this.chunks.has(candidate) &&
          !this.pendingChunks?.has(candidate) &&
          this.terrain.chunks.has(candidate)) {
        this.createChunk(x, z);
      }
    }
  }

  removeChunk(chunkX, chunkZ) {
    const key = chunkX + ',' + chunkZ;
    const pending = this.pendingChunks?.get(key);
    if (pending) {
      pending.cancelled = true;
      this.pendingChunks.delete(key);
    }
    const mesh = this.chunks.get(key);
    if (!mesh) {
      this.chunks.delete(key);
      return;
    }
    this.terrain.environmentGroup?.remove(mesh);
    mesh.geometry.dispose();
    this.chunks.delete(key);
  }

  update(timeSeconds) {
    this.time = Number(timeSeconds) || 0;
    if (this.shader) this.shader.uniforms.uGrassTime.value = this.time;
  }

  dispose() {
    if (this.grassWorkFrame != null) cancelAnimationFrame(this.grassWorkFrame);
    this.grassWorkFrame = null;
    if (this.grassWorkQueue) this.grassWorkQueue.length = 0;

    for (const job of this.pendingChunks?.values() ?? []) job.cancelled = true;
    this.pendingChunks?.clear();
    this.activeChunkKey = null;
    for (const mesh of this.chunks.values()) {
      if (!mesh) continue;
      this.terrain.environmentGroup?.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.clear();
    this.geometry.dispose();
    this.material.dispose();
    this.shader = null;
  }
}
