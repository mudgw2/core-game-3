import * as THREE from 'three';

/**
 * CORE terrain v3: deterministic, domain-warped fractal terrain.
 *
 * The server owns generation identity and UWP interpretation. This renderer
 * consumes the authoritative terrain_seed and the server's resolved parameter
 * set; it never substitutes a browser-generated seed or UWP profile.
 *
 * Frequency units are cycles per 10 km of local surface distance. Elevations
 * are metres. Chunk vertices are sampled in absolute world coordinates so
 * shared edges are identical.
 */
export class SphericalTerrainGenerator {
  constructor(scene) {
    this.scene = scene;
    this.mesh = null;
    this.environmentGroup = null;
    this.terrainGeometry = null;
    this.terrainMaterial = null;
    this.waterMaterial = null;
    this.waterMeshes = new Set();
    this.referenceGroup = null;
    this.metrics = null;
    this.chunks = new Map();
    this.chunkWidth = 1200;
    this.chunkRadius = 3;
    this.segments = 108;
    this.seed = 0;
    this.seedText = '';
    this.parameters = null;
    this.sampleHeight = () => 0;
    this.groundHeightAt = () => 0;
    this.planetRadiusMetres = 4000000;
    this.lodGroups = [];
    this.lodCenterX = null;
    this.lodCenterZ = null;
    this.wireframe = false;
    this.lastStreamBuildMs = 0;
    this.lastStreamChunksCreated = 0;
    this.lastStreamChunksRemoved = 0;
    this.maxStreamBuildMs = 0;
    this.lastStreamTimestamp = 0;
    this.pendingStreamTasks = 0;
    this.pendingChunkKeys = [];
    this.pendingRemovalKeys = [];
    this.requiredChunkKeys = new Set();
    this.pendingDistantCenter = null;
    this.pendingDistantRings = [];
  }

  hash(text) {
    let value = 2166136261;
    for (let i = 0; i < String(text).length; i++) {
      value = Math.imul(value ^ String(text).charCodeAt(i), 16777619);
    }
    return value >>> 0;
  }

  lattice(ix, iz, salt = 0) {
    let value = this.seed ^ Math.imul(ix, 0x1f123bb5) ^ Math.imul(iz, 0x5f356495) ^ salt;
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
    value ^= value >>> 16;
    return (value >>> 0) / 2147483647.5 - 1;
  }

  smooth(t) { return t * t * (3 - 2 * t); }

  noise(x, z, salt = 0) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = this.smooth(x - ix), fz = this.smooth(z - iz);
    const a = THREE.MathUtils.lerp(this.lattice(ix, iz, salt), this.lattice(ix + 1, iz, salt), fx);
    const b = THREE.MathUtils.lerp(this.lattice(ix, iz + 1, salt), this.lattice(ix + 1, iz + 1, salt), fx);
    return THREE.MathUtils.lerp(a, b, fz);
  }

  getTerrainPalette() {
    if (!this.terrainPalette) {
      this.terrainPalette = {
        deepSeabed: new THREE.Color(0x263a43),
        shallowSeabed: new THREE.Color(0x59665f),
        sand: new THREE.Color(0xc8b487),
        grass: new THREE.Color(0x718b50),
        lowland: new THREE.Color(0x687b45),
        upland: new THREE.Color(0x8b8760),
        rock: new THREE.Color(0xb0aa98)
      };
    }
    return this.terrainPalette;
  }

  setTerrainColor(elevation, target, palette = this.getTerrainPalette()) {
    const depth = this.parameters.oceanDepthMetres;
    const hillHeight = this.parameters.hillHeightMetres;
    const mountainHeight = this.parameters.mountainHeightMetres;

    if (elevation < 0) {
      const depthBlend = THREE.MathUtils.smoothstep(-elevation, 0, depth);
      target.copy(palette.shallowSeabed).lerp(palette.deepSeabed, depthBlend);
    } else if (elevation < 3) {
      // A narrow beach band immediately above sea level.
      target.copy(palette.sand).lerp(palette.grass, THREE.MathUtils.smoothstep(elevation, 0.8, 3));
    } else if (elevation < 14) {
      // Sand gives way to green quickly as the land rises inland.
      target.copy(palette.grass).lerp(palette.lowland, THREE.MathUtils.smoothstep(elevation, 3, 14));
    } else if (elevation < hillHeight) {
      target.copy(palette.lowland).lerp(palette.upland, THREE.MathUtils.clamp((elevation - 14) / Math.max(1, hillHeight - 14), 0, 1));
    } else {
      target.copy(palette.upland).lerp(palette.rock, THREE.MathUtils.clamp((elevation - hillHeight) / Math.max(1, mountainHeight - hillHeight), 0, 1));
    }
  }

  surfaceHeightAt(x, z) {
    const radius = this.planetRadiusMetres;
    const distanceSquared = x * x + z * z;
    // Local tangent-plane approximation to a sphere. It is negligible close
    // to the player and naturally lowers distant terrain toward the horizon.
    return this.sampleHeight(x, z) - distanceSquared / (2 * radius);
  }

  disposeDistantRings() {
    for (const group of this.lodGroups) {
      this.environmentGroup?.remove(group);
      group.traverse(object => object.geometry?.dispose());
    }
    this.lodGroups = [];
    this.lodCenterX = this.lodCenterZ = null;
  }

  createDistantRing(centerX, centerZ, innerExtent, outerExtent, segments, name) {
    const width = outerExtent * 2;
    const step = width / segments;
    const count = (segments + 1) * (segments + 1);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const indices = [];
    const palette = this.getTerrainPalette();
    const hazeColor = new THREE.Color(0xaec7d2);
    const color = new THREE.Color();
    const half = outerExtent;
    const grid = Array.from({ length: segments + 1 }, () => new Array(segments + 1));
    for (let row = 0; row <= segments; row++) {
      const localZ = -half + row * step;
      const worldZ = centerZ + localZ;
      for (let col = 0; col <= segments; col++) {
        const localX = -half + col * step;
        const worldX = centerX + localX;
        const index = row * (segments + 1) + col;
        const rawHeight = this.sampleHeight(worldX, worldZ);
        const curvature = (worldX * worldX + worldZ * worldZ) / (2 * this.planetRadiusMetres);
        positions[index * 3] = localX;
        positions[index * 3 + 1] = rawHeight - curvature;
        positions[index * 3 + 2] = localZ;
        this.setTerrainColor(rawHeight, color, palette);
        color.lerp(hazeColor, THREE.MathUtils.smoothstep(Math.hypot(localX, localZ), 18000, 160000) * 0.82);
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
        grid[row][col] = { x: localX, z: localZ, height: rawHeight };
      }
    }
    const group = new THREE.Group();
    group.name = name;
    group.position.set(centerX, 0, centerZ);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    for (let row = 0; row < segments; row++) {
      const localZ = -half + (row + 0.5) * step;
      for (let col = 0; col < segments; col++) {
        const localX = -half + (col + 0.5) * step;
        if (Math.abs(localX) < innerExtent && Math.abs(localZ) < innerExtent) continue;
        const a = row * (segments + 1) + col, b = a + 1, c = a + segments + 1, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.terrainMaterial);
    mesh.name = name + '_Terrain';
    mesh.receiveShadow = false;
    group.add(mesh);

    // Clip each distant-ring water triangle to the sampled sea-level contour.
    // Terrain grid resolution is unchanged; only submerged triangle portions
    // are emitted, with crossings solved against the procedural height field.
    const waterPositions = [], waterDepths = [], waterIndices = [];
    const intersection = (a, b) => {
      let low = a, high = b;
      for (let iteration = 0; iteration < 14; iteration++) {
        const x = (low.x + high.x) * 0.5, z = (low.z + high.z) * 0.5;
        const h = this.sampleHeight(centerX + x, centerZ + z);
        const mid = { x, z, height: h };
        if ((h < 0) === (low.height < 0)) low = mid;
        else high = mid;
      }
      const x = (low.x + high.x) * 0.5, z = (low.z + high.z) * 0.5;
      return { x, z, height: this.sampleHeight(centerX + x, centerZ + z) };
    };
    const clipTriangle = triangle => {
      const clipped = [];
      for (let i = 0; i < 3; i++) {
        const current = triangle[i], next = triangle[(i + 1) % 3];
        const currentWet = current.height < 0, nextWet = next.height < 0;
        if (currentWet) clipped.push(current);
        if (currentWet !== nextWet) clipped.push(intersection(current, next));
      }
      if (clipped.length < 3) return;
      const base = waterDepths.length;
      for (const v of clipped) {
        const wx = centerX + v.x, wz = centerZ + v.z;
        const curvature = (wx * wx + wz * wz) / (2 * this.planetRadiusMetres);
        waterPositions.push(v.x, -curvature + 0.12, v.z);
        waterDepths.push(Math.max(0, -v.height));
      }
      for (let i = 1; i < clipped.length - 1; i++) waterIndices.push(base, base + i, base + i + 1);
    };
    for (let row = 0; row < segments; row++) {
      const localZ = -half + (row + 0.5) * step;
      for (let col = 0; col < segments; col++) {
        const localX = -half + (col + 0.5) * step;
        if (Math.abs(localX) < innerExtent && Math.abs(localZ) < innerExtent) continue;
        const a = grid[row][col], b = grid[row][col + 1];
        const c = grid[row + 1][col], d = grid[row + 1][col + 1];
        clipTriangle([a, c, b]);
        clipTriangle([b, c, d]);
      }
    }
    const waterGeometry = new THREE.BufferGeometry();
    waterGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(waterPositions), 3));
    waterGeometry.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(waterDepths.length).fill(1), 1));
    waterGeometry.setAttribute('depth', new THREE.BufferAttribute(new Float32Array(waterDepths), 1));
    waterGeometry.setIndex(waterIndices);
    waterGeometry.computeVertexNormals();
    const waterMesh = new THREE.Mesh(waterGeometry, this.waterMaterial);
    waterMesh.name = name + '_Water';
    waterMesh.renderOrder = 2;
    waterMesh.frustumCulled = false;
    group.add(waterMesh);
    this.environmentGroup.add(group);
    this.lodGroups.push(group);
    return { vertices: count, triangles: indices.length / 3 };
  }
  updateDistantRings(centerX, centerZ) {
    if (centerX === this.lodCenterX && centerZ === this.lodCenterZ) return;
    this.disposeDistantRings();
    this.lodCenterX = centerX;
    this.lodCenterZ = centerZ;
    const rings = [
      { inner: 4200, outer: 6000, segments: 120, name: 'CORE_LOD_01_0_6KM' },
      { inner: 6000, outer: 12000, segments: 120, name: 'CORE_LOD_02_6_12KM' },
      { inner: 12000, outer: 24000, segments: 120, name: 'CORE_LOD_03_12_24KM' },
      { inner: 24000, outer: 48000, segments: 120, name: 'CORE_LOD_04_24_48KM' },
      { inner: 48000, outer: 96000, segments: 160, name: 'CORE_LOD_05_48_96KM' },
      { inner: 96000, outer: 160000, segments: 192, name: 'CORE_LOD_06_96_160KM' }
    ];
    let vertices = 0;
    let triangles = 0;
    for (const ring of rings) {
      const result = this.createDistantRing(centerX, centerZ, ring.inner, ring.outer, ring.segments, ring.name);
      vertices += result.vertices;
      triangles += result.triangles;
    }
    this.lodMetrics = { rings: rings.length, vertices, triangles, maximumDistanceMetres: 160000 };
  }

  disposeCurrent() {
    if (this.environmentGroup) {
      this.scene.remove(this.environmentGroup);
      this.environmentGroup.traverse(object => object.geometry?.dispose());
    }
    this.terrainMaterial?.dispose();
    this.waterMaterial?.dispose();
    this.waterMeshes.clear();
    if (this.referenceGroup) {
      this.referenceGroup.traverse(object => {
        if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
        else if (object.material) object.material.dispose();
      });
    }
    this.chunks.clear();
    this.pendingChunkKeys = [];
    this.pendingRemovalKeys = [];
    this.requiredChunkKeys.clear();
    this.pendingDistantCenter = null;
    this.pendingDistantRings = [];
    this.lodGroups = [];
    this.lodCenterX = this.lodCenterZ = null;
    this.mesh = this.environmentGroup = this.terrainGeometry = this.terrainMaterial = this.waterMaterial = this.referenceGroup = null;
    this.centerChunkX = this.centerChunkZ = null;
  }

  createChunk(chunkX, chunkZ) {
    const segments = this.segments, width = this.chunkWidth, half = width / 2;
    let minRawHeight = Infinity, maxRawHeight = -Infinity;
    // Classify with the existing grid first, then refine the actual land mesh
    // only where the sampled terrain crosses sea level.
    for (let row = 0; row <= segments; row++) {
      const localZ = -half + row / segments * width;
      const worldZ = chunkZ * width + localZ;
      for (let col = 0; col <= segments; col++) {
        const localX = -half + col / segments * width;
        const rawHeight = this.sampleHeight(chunkX * width + localX, worldZ);
        minRawHeight = Math.min(minRawHeight, rawHeight);
        maxRawHeight = Math.max(maxRawHeight, rawHeight);
      }
    }
    const coastalChunk = minRawHeight < -0.25 && maxRawHeight > 0.25;
    const terrainSegments = segments * (coastalChunk ? 3 : 1);
    const positions = new Float32Array((terrainSegments + 1) * (terrainSegments + 1) * 3);
    const colors = new Float32Array(positions.length);
    const indices = [];
    let minElevation = Infinity, maxElevation = -Infinity;
    const palette = this.getTerrainPalette();
    const color = new THREE.Color();

    for (let row = 0; row <= terrainSegments; row++) {
      const localZ = -half + row / terrainSegments * width;
      const worldZ = chunkZ * width + localZ;
      for (let col = 0; col <= terrainSegments; col++) {
        const localX = -half + col / terrainSegments * width;
        const worldX = chunkX * width + localX;
        const index = row * (terrainSegments + 1) + col;
        const rawHeight = this.sampleHeight(worldX, worldZ);
        const curvature = (worldX * worldX + worldZ * worldZ) / (2 * this.planetRadiusMetres);
        const y = rawHeight - curvature;
        positions[index * 3] = localX;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = localZ;
        this.setTerrainColor(rawHeight, color, palette);
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
        minElevation = Math.min(minElevation, y);
        maxElevation = Math.max(maxElevation, y);
      }
    }

    for (let row = 0; row < terrainSegments; row++) {
      for (let col = 0; col < terrainSegments; col++) {
        const a = row * (terrainSegments + 1) + col, b = a + 1, c = a + terrainSegments + 1, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const terrain = new THREE.Mesh(geometry, this.terrainMaterial);
    // Coastal land and water now share the same 3x sampling resolution.
    const waterSegments = segments * (coastalChunk ? 3 : 2);
    // Clip each water-grid triangle against the actual generated sea-level
    // contour. Edge crossings are located by bisection against sampleHeight,
    // rather than linearly interpolating a coarse signed-depth attribute.
    // This makes the visible shoreline follow the terrain height field instead
    // of the straight edges of the water grid.
    const waterSide = waterSegments + 1;
    const waterPositions = [];
    const waterDepths = [];
    const waterIndices = [];
    const sampleWaterVertex = (localX, localZ) => ({
      x: localX,
      z: localZ,
      height: this.sampleHeight(chunkX * width + localX, chunkZ * width + localZ)
    });
    const shorelineIntersection = (a, b) => {
      let low = a, high = b;
      for (let iteration = 0; iteration < 14; iteration++) {
        const midX = (low.x + high.x) * 0.5;
        const midZ = (low.z + high.z) * 0.5;
        const mid = sampleWaterVertex(midX, midZ);
        if ((mid.height < 0) === (low.height < 0)) low = mid;
        else high = mid;
      }
      const x = (low.x + high.x) * 0.5;
      const z = (low.z + high.z) * 0.5;
      return { x, z, height: this.sampleHeight(chunkX * width + x, chunkZ * width + z) };
    };
    // Marching-squares water fill: classify each grid cell by its four
    // corners, solve sea-level crossings on the cell edges, and triangulate
    // wet polygons without imposing a fixed diagonal across the cell.

    const grid = Array.from({ length: waterSide }, (_, row) =>
      Array.from({ length: waterSide }, (_, col) =>
        sampleWaterVertex(-half + col / waterSegments * width, -half + row / waterSegments * width)
      )
    );
    const addWaterPolygon = polygon => {
      if (polygon.length < 3) return;
      const base = waterPositions.length / 3;
      for (const vertex of polygon) {
        const worldX = chunkX * width + vertex.x;
        const worldZ = chunkZ * width + vertex.z;
        const curvature = (worldX * worldX + worldZ * worldZ) / (2 * this.planetRadiusMetres);
        waterPositions.push(vertex.x, -curvature + 0.12, vertex.z);
        waterDepths.push(Math.max(0, -vertex.height));
      }
      for (let i = 1; i < polygon.length - 1; i++) {
        waterIndices.push(base, base + i, base + i + 1);
      }
    };
    const cellEdgeIntersection = (a, b) => shorelineIntersection(a, b);
    const addMarchingSquaresCell = (a, b, d, e) => {
      // Clockwise corner order: top-left, top-right, bottom-right, bottom-left.
      const corners = [a, b, d, e];
      const wet = corners.map(vertex => vertex.height < 0);
      const wetCount = wet.filter(Boolean).length;
      if (wetCount === 0) return;
      if (wetCount === 4) {
        addWaterPolygon(corners);
        return;
      }
      const crossings = corners.map((corner, index) => {
        const next = (index + 1) % 4;
        return wet[index] !== wet[next] ? cellEdgeIntersection(corner, corners[next]) : null;
      });
      const center = sampleWaterVertex(
        (a.x + d.x) * 0.5,
        (a.z + d.z) * 0.5
      );
      // Walk each contiguous run of wet corners. Opposite-corner cases are
      // disambiguated by the sampled cell centre, producing two regions that
      // either remain separate or meet at the centre instead of a fixed
      // triangle diagonal.
      const starts = [];
      for (let i = 0; i < 4; i++) {
        if (wet[i] && !wet[(i + 3) % 4]) starts.push(i);
      }
      for (const first of starts) {
        const run = [];
        let index = first;
        while (wet[index] && run.length < 4) {
          run.push(corners[index]);
          index = (index + 1) % 4;
        }
        const last = (first + run.length - 1) % 4;
        const polygon = [...run];
        const exitCrossing = crossings[last];
        const entryCrossing = crossings[(first + 3) % 4];
        if (exitCrossing) polygon.push(exitCrossing);
        if (starts.length > 1 && center.height < 0) polygon.push(center);
        if (entryCrossing) polygon.push(entryCrossing);
        addWaterPolygon(polygon);
      }
    };
    for (let row = 0; row < waterSegments; row++) {
      for (let col = 0; col < waterSegments; col++) {
        const a = grid[row][col], b = grid[row][col + 1];
        const d = grid[row + 1][col + 1], e = grid[row + 1][col];
        addMarchingSquaresCell(a, b, d, e);
      }
    }
    const waterVertexCount = waterDepths.length;
    const waterGeometry = new THREE.BufferGeometry();
    waterGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(waterPositions), 3));
    waterGeometry.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(waterDepths.length).fill(1), 1));
    waterGeometry.setAttribute('depth', new THREE.BufferAttribute(new Float32Array(waterDepths), 1));
    waterGeometry.setIndex(waterIndices);
    waterGeometry.computeVertexNormals();
    const waterMesh = new THREE.Mesh(waterGeometry, this.waterMaterial);
    waterMesh.name = 'CORE_Water_' + chunkX + '_' + chunkZ;
    waterMesh.position.set(chunkX * width, 0, chunkZ * width);
    waterMesh.renderOrder = 2;
    waterMesh.frustumCulled = false;
    this.environmentGroup.add(waterMesh);
    this.waterMeshes.add(waterMesh);
    terrain.name = chunkX === 0 && chunkZ === 0 ? 'CORE_Terrain' : 'CORE_Terrain_' + chunkX + '_' + chunkZ;
    terrain.position.set(chunkX * width, 0, chunkZ * width);
    terrain.receiveShadow = terrain.castShadow = true;
    this.environmentGroup.add(terrain);
    this.chunks.set(chunkX + ',' + chunkZ, {
      mesh: terrain, geometry, waterMesh, waterGeometry, minElevation, maxElevation,
      waterVertices: waterVertexCount, waterTriangles: waterIndices.length / 3, coastalChunk,
      terrainSegments, minRawHeight, maxRawHeight
    });
    if (!this.terrainGeometry) this.terrainGeometry = geometry;
  }

  scheduleStreaming(centerX, centerZ) {
    this.centerChunkX = centerX;
    this.centerChunkZ = centerZ;
    this.requiredChunkKeys = new Set();
    const missing = [];
    for (let z = centerZ - this.chunkRadius; z <= centerZ + this.chunkRadius; z++) {
      for (let x = centerX - this.chunkRadius; x <= centerX + this.chunkRadius; x++) {
        const key = x + ',' + z;
        this.requiredChunkKeys.add(key);
        if (!this.chunks.has(key)) {
          const dx = x - centerX, dz = z - centerZ;
          missing.push({ key, distance: dx * dx + dz * dz });
        }
      }
    }
    // Build the closest chunks first so the immediate surroundings become
    // usable before the outer edge of the streaming window.
    missing.sort((a, b) => a.distance - b.distance);
    this.pendingChunkKeys = missing.map(item => item.key);
    this.pendingRemovalKeys = [...this.chunks.keys()]
      .filter(key => !this.requiredChunkKeys.has(key))
      .sort((a, b) => {
        const [ax, az] = a.split(',').map(Number);
        const [bx, bz] = b.split(',').map(Number);
        return ((bx - centerX) ** 2 + (bz - centerZ) ** 2)
          - ((ax - centerX) ** 2 + (az - centerZ) ** 2);
      });
    this.pendingDistantCenter = { x: centerX * this.chunkWidth, z: centerZ * this.chunkWidth };
    this.shorelineDiagnosticPending = true;
    this.pendingDistantRings = [];
    this.lodMetrics = { rings: 0, vertices: 0, triangles: 0, maximumDistanceMetres: 0 };
  }

  removeChunk(key) {
    const chunk = this.chunks.get(key);
    if (!chunk) return false;
    this.environmentGroup.remove(chunk.mesh);
    this.environmentGroup.remove(chunk.waterMesh);
    this.waterMeshes.delete(chunk.waterMesh);
    chunk.geometry.dispose();
    chunk.waterGeometry.dispose();
    this.chunks.delete(key);
    return true;
  }

  updateStreaming(worldX, worldZ) {
    if (!this.environmentGroup || !this.terrainMaterial) return false;
    const centerX = Math.floor(worldX / this.chunkWidth);
    const centerZ = Math.floor(worldZ / this.chunkWidth);
    if (centerX !== this.centerChunkX || centerZ !== this.centerChunkZ) {
      this.scheduleStreaming(centerX, centerZ);
    }

    const streamStarted = performance.now();
    let createdChunks = 0;
    let removedChunks = 0;
    let changed = false;

    // Keep each animation frame to one expensive streaming task. Geometry
    // generation and disposal are intentionally spread across successive frames.
    while (this.pendingChunkKeys.length) {
      const key = this.pendingChunkKeys.shift();
      if (!this.requiredChunkKeys.has(key) || this.chunks.has(key)) continue;
      const [x, z] = key.split(',').map(Number);
      this.createChunk(x, z);
      createdChunks++;
      changed = true;
      break;
    }

    if (!changed) {
      while (this.pendingRemovalKeys.length) {
        const key = this.pendingRemovalKeys.shift();
        if (!this.requiredChunkKeys.has(key) && this.removeChunk(key)) {
          removedChunks++;
          changed = true;
          break;
        }
      }
    }

    // Rebuild the distant horizon only after nearby chunk work has settled.
    // Each LOD ring is also generated on its own frame to avoid a large rebuild spike.
    if (!changed && !this.pendingChunkKeys.length && !this.pendingRemovalKeys.length) {
      if (this.pendingDistantCenter && !this.pendingDistantRings.length) {
        this.disposeDistantRings();
        this.lodCenterX = this.pendingDistantCenter.x;
        this.lodCenterZ = this.pendingDistantCenter.z;
        this.pendingDistantRings = [
          { inner: 4200, outer: 6000, segments: 120, name: 'CORE_LOD_01_0_6KM' },
          { inner: 6000, outer: 12000, segments: 120, name: 'CORE_LOD_02_6_12KM' },
          { inner: 12000, outer: 24000, segments: 120, name: 'CORE_LOD_03_12_24KM' },
          { inner: 24000, outer: 48000, segments: 120, name: 'CORE_LOD_04_24_48KM' },
          { inner: 48000, outer: 96000, segments: 160, name: 'CORE_LOD_05_48_96KM' },
          { inner: 96000, outer: 160000, segments: 192, name: 'CORE_LOD_06_96_160KM' }
        ];
      }
      if (this.pendingDistantRings.length) {
        const ring = this.pendingDistantRings.shift();
        const result = this.createDistantRing(
          this.lodCenterX, this.lodCenterZ,
          ring.inner, ring.outer, ring.segments, ring.name
        );
        this.lodMetrics.rings++;
        this.lodMetrics.vertices += result.vertices;
        this.lodMetrics.triangles += result.triangles;
        this.lodMetrics.maximumDistanceMetres = ring.outer;
        changed = true;
      }
      if (!this.pendingDistantRings.length) this.pendingDistantCenter = null;
    }

    this.terrainGeometry = this.chunks.values().next().value?.geometry ?? null;
    if (this.metrics) {
      const chunks = [...this.chunks.values()];
      this.metrics.loadedChunks = chunks.length;
      this.metrics.loadedWidthMetres = (this.chunkRadius * 2 + 1) * this.chunkWidth;
      this.metrics.vertices = chunks.reduce((total, chunk) => total
        + chunk.geometry.attributes.position.count + chunk.waterVertices, 0)
        + (this.lodMetrics?.vertices ?? 0);
      this.metrics.triangles = chunks.reduce((total, chunk) => total
        + chunk.geometry.index.count / 3 + chunk.waterTriangles, 0)
        + (this.lodMetrics?.triangles ?? 0);
      this.metrics.coastalHighResolutionChunks = chunks.filter(chunk => chunk.coastalChunk).length;
      this.metrics.distantRings = this.lodMetrics?.rings ?? 0;
      this.metrics.horizonDistanceMetres = this.lodMetrics?.maximumDistanceMetres ?? 0;
      if (chunks.length) {
        this.metrics.minElevation = Math.min(...chunks.map(chunk => chunk.minElevation));
        this.metrics.maxElevation = Math.max(...chunks.map(chunk => chunk.maxElevation));
      }
    }

    if (changed) {
      this.lastStreamBuildMs = performance.now() - streamStarted;
      this.lastStreamChunksCreated = createdChunks;
      this.lastStreamChunksRemoved = removedChunks;
      this.maxStreamBuildMs = Math.max(this.maxStreamBuildMs, this.lastStreamBuildMs);
      this.lastStreamTimestamp = performance.now();
    }
    this.pendingStreamTasks = this.pendingChunkKeys.length
      + this.pendingRemovalKeys.length
      + this.pendingDistantRings.length
      + (this.pendingDistantCenter ? 1 : 0);
    if (this.shorelineDiagnosticPending && this.pendingStreamTasks === 0) {
      const chunks = [...this.chunks.entries()].map(([key, chunk]) => ({
        key,
        coastal: chunk.coastalChunk,
        terrainSegments: chunk.terrainSegments,
        rawHeightRange: [Number(chunk.minRawHeight.toFixed(2)), Number(chunk.maxRawHeight.toFixed(2))]
      }));
      console.info('[CORE shoreline diagnostic]', {
        chunkWidthMetres: this.chunkWidth,
        loadedChunks: chunks.length,
        coastalChunks: chunks.filter(chunk => chunk.coastal).length,
        terrainResolution: [...new Set(chunks.map(chunk => chunk.terrainSegments))].sort((a, b) => a - b),
        chunks,
        nearestDistantRingMetres: 4200,
        distantRingSegments: this.lodGroups.map(group => ({
          name: group.name,
          terrainGrid: group.children.find(child => child.name.endsWith('_Terrain'))?.geometry?.attributes?.position?.count ?? 0
        }))
      });
      this.shorelineDiagnosticPending = false;
    }
    return changed;
  }

  resolveParameters(definition, world) {
    const source = definition.generator?.parameters;
    if (!source || typeof source !== 'object') throw new Error('Authoritative terrain parameters are missing.');
    const number = (key, fallback, min, max) => {
      const value = Number(source[key] ?? fallback);
      if (!Number.isFinite(value) || value < min || value > max) throw new Error('Invalid terrain parameter: ' + key);
      return value;
    };
    const uwp = String(world.uwp ?? '').toUpperCase();
    const hex = '0123456789ABCDEF';
    const uwpAtmosphere = hex.indexOf(uwp[2]);
    const uwpHydro = hex.indexOf(uwp[3]);
    if (uwp.length < 4 || uwpAtmosphere < 0 || uwpHydro < 0) throw new Error('World UWP is missing valid atmosphere or hydrographics codes.');
    const atmosphere = number('atmosphere_code', uwpAtmosphere, 0, 15);
    const hydro = number('hydrographics_fraction', uwpHydro / 10, 0, 1);
    if (Math.round(atmosphere) !== uwpAtmosphere || Math.abs(hydro - uwpHydro / 10) > 0.000001) {
      throw new Error('Terrain parameters do not match the authoritative world UWP.');
    }
    // Surface-water eligibility comes from the validated UWP itself. The
    // optional generator flag is metadata and must not suppress oceans when
    // it is missing or stale in a preview response.
    const waterAllowed = atmosphere > 0 && hydro > 0;
    const elevationScale = number('elevation_scale_km', 8, 0.1, 100) * 1000;
    const oceanDepth = number('ocean_depth_scale_km', 2, 0.05, 50) * 1000;
    const exaggeration = number('relief_exaggeration', 1, 0.1, 10);
    const mountainFrequency = number('mountain_frequency', 8, 0.1, 100);
    const regionalFrequency = number('regional_frequency', 3, 0.1, 100);
    const continentalFrequency = number('continental_frequency', 1.6, 0.1, 100);
    const detailFrequency = number('detail_frequency', 24, 0.1, 200);
    const warp = number('domain_warp_strength', 0.22, 0, 1);
    const mountainThreshold = number('mountain_threshold', 0.8, 0, 1);
    const hillThreshold = number('hill_threshold', 0.58, 0, 1);
    const spawnLand = source.spawn_land && typeof source.spawn_land === 'object' ? source.spawn_land : null;
    return {
      atmosphere, hydro, waterAllowed,
      continentalFrequency, regionalFrequency, mountainFrequency, detailFrequency, warp,
      mountainThreshold, hillThreshold, spawnLand,
      elevationMetres: THREE.MathUtils.clamp(elevationScale * 0.003 * exaggeration, 12, 220),
      oceanDepthMetres: THREE.MathUtils.clamp(oceanDepth * 0.003, 8, 140),
      hillHeightMetres: THREE.MathUtils.clamp(elevationScale * 0.0009, 8, 55),
      mountainHeightMetres: THREE.MathUtils.clamp(elevationScale * 0.04 * exaggeration, 100, 800)
    };
  }

  resolveGeography(geography) {
    const map = geography?.map;
    const cells = Array.isArray(map?.hexes) ? map.hexes : [];
    const columns = Number(map?.columns), rows = Number(map?.rows);
    const scaleKm = Number(map?.hex_scale_km);
    if (!Number.isInteger(columns) || !Number.isInteger(rows) ||
        columns < 1 || rows < 1 || !(scaleKm > 0) || cells.length === 0) {
      throw new Error('Authoritative geography hex map is missing or invalid.');
    }
    const byAxial = new Map();
    for (const cell of cells) {
      const q = Number(cell?.q), r = Number(cell?.r);
      if (!Number.isInteger(q) || !Number.isInteger(r) ||
          q < 0 || q >= columns || r < 0 || r >= rows ||
          typeof cell.water !== 'boolean') {
        throw new Error('Authoritative geography contains an invalid hex cell.');
      }
      byAxial.set(q + ':' + r, cell);
    }
    if (byAxial.size !== columns * rows) {
      throw new Error('Authoritative geography hex map is incomplete.');
    }
    return { columns, rows, radiusMetres: scaleKm * 500, byAxial };
  }

  geographyAt(x, z) {
    const map = this.geographyMap;
    if (!map) return null;
    // Geography uses pointy-top axial hexes. The map is centred on the
    // workbench origin; hex_scale_km is interpreted as point-to-point width.
    const radius = map.radiusMetres;
    const localX = x / radius, localZ = z / radius;
    const fractionalR = (2 / 3) * localZ;
    const fractionalQ = localX / Math.sqrt(3) - fractionalR / 2;
    const fractionalS = -fractionalQ - fractionalR;
    let q = Math.round(fractionalQ), r = Math.round(fractionalR), s = Math.round(fractionalS);
    const qError = Math.abs(q - fractionalQ), rError = Math.abs(r - fractionalR), sError = Math.abs(s - fractionalS);
    if (qError > rError && qError > sError) q = -r - s;
    else if (rError > sError) r = -q - s;
    const centerQ = (map.columns - 1) / 2, centerR = (map.rows - 1) / 2;
    const cellQ = q + Math.round(centerQ), cellR = r + Math.round(centerR);
    const cell = map.byAxial.get(cellQ + ':' + cellR);
    if (!cell) return null;
    const centerX = Math.sqrt(3) * radius * (q + r / 2);
    const centerZ = 1.5 * radius * r;
    const dx = x - centerX, dz = z - centerZ;
    const edgeDistance = Math.sqrt(3) * radius / 2 -
      Math.max(Math.abs(dx), Math.abs(0.5 * dx + Math.sqrt(3) * 0.5 * dz),
        Math.abs(-0.5 * dx + Math.sqrt(3) * 0.5 * dz));
    return { cell, edgeDistance };
  }

  generate({ worldData, detail = 5, wireframe = false } = {}) {
    const world = worldData?.world, geography = worldData?.geography, definition = worldData?.terrain;
    if (!world || !geography || !definition) throw new Error('World, geography, and terrain records are required.');
    if (Number(definition.generator?.version ?? 0) !== 3 || definition.generator?.parameters?.algorithm !== 'core_domain_warped_fractal_v3') {
      throw new Error('Unsupported or mismatched CORE terrain generator version. Expected v3.');
    }
    const seedText = String(definition.world?.terrain_seed ?? '');
    if (!seedText) throw new Error('Authoritative terrain seed is missing.');
    const planetRadiusKm = Number(definition.world?.radius_km ?? geography.planet?.radius_km ?? 0);
    if (!(planetRadiusKm > 0)) throw new Error('Authoritative planetary radius is invalid.');
    if (String(definition.world?.id ?? '') !== String(world.id ?? '') ||
        String(definition.world?.seed ?? '') !== String(world.seed ?? '')) {
      throw new Error('Terrain definition identity does not match the resolved world.');
    }

    const detailLevel = THREE.MathUtils.clamp(Math.round(Number(detail) || 5), 2, 8);
    this.segments = 48 + detailLevel * 12;
    this.seedText = seedText;
    // Hash only converts the server-provided terrain_seed into a numeric lattice
    // key. The seed string itself is not re-derived or replaced.
    this.seed = this.hash(seedText);
    this.parameters = this.resolveParameters(definition, world);
    this.geographyMap = this.resolveGeography(geography);
    this.wireframe = Boolean(wireframe);
    const p = this.parameters;
    const waterThreshold = p.waterAllowed ? 1 - 2 * p.hydro : Infinity;
    const frequency = value => value / 10; // frequency values are cycles per 10 km.
    this.sampleHeight = (x, z) => {
      const kmX = x / 1000, kmZ = z / 1000;
      const warpX = this.noise(kmX * frequency(p.regionalFrequency), kmZ * frequency(p.regionalFrequency), 0x12a5) * p.warp;
      const warpZ = this.noise(kmX * frequency(p.regionalFrequency) + 17.3, kmZ * frequency(p.regionalFrequency) - 9.1, 0x71c3) * p.warp;
      const cx = kmX * frequency(p.continentalFrequency) + warpX;
      const cz = kmZ * frequency(p.continentalFrequency) + warpZ;
      const continental = this.noise(cx, cz, 0x1021) * 0.72
        + this.noise(cx * 2.03, cz * 2.03, 0x2043) * 0.20
        + this.noise(cx * 4.07, cz * 4.07, 0x4087) * 0.08;
      const region = this.noise(kmX * frequency(p.regionalFrequency) + warpX, kmZ * frequency(p.regionalFrequency) + warpZ, 0x519b);
      const broadRelief = this.noise(kmX * frequency(p.continentalFrequency * 0.75), kmZ * frequency(p.continentalFrequency * 0.75), 0x31d7);
      // A secondary regional octave breaks up oversized smooth hills without
      // changing continental placement or the coastline field.
      const subRegion = this.noise(
        kmX * frequency(p.regionalFrequency * 2.4) + warpX * 0.7,
        kmZ * frequency(p.regionalFrequency * 2.4) + warpZ * 0.7,
        0x4f1b
      );
      // Domain-warp the mountain field so ridge systems meander instead of
      // appearing as evenly spaced contour bands.
      const mountainWarpX = this.noise(
        kmX * frequency(p.regionalFrequency * 0.65) + 31.7,
        kmZ * frequency(p.regionalFrequency * 0.65) - 14.2,
        0x7c15
      ) * p.warp * 0.55;
      const mountainWarpZ = this.noise(
        kmX * frequency(p.regionalFrequency * 0.65) - 8.4,
        kmZ * frequency(p.regionalFrequency * 0.65) + 22.9,
        0x8b31
      ) * p.warp * 0.55;
      const ridgeX = kmX * frequency(p.mountainFrequency) + mountainWarpX;
      const ridgeZ = kmZ * frequency(p.mountainFrequency) + mountainWarpZ;
      const ridgeNoise = this.noise(ridgeX, ridgeZ, 0x6a09);
      const ridgeDetail = this.noise(ridgeX * 2.1, ridgeZ * 2.1, 0x6a0b);
      const ridgeRuggedness = this.noise(ridgeX * 4.2, ridgeZ * 4.2, 0x6a0d);
      // Layer a finer ridge octave into the main system so long mountain
      // chains break into irregular spurs and subsidiary peaks.
      const ridges = THREE.MathUtils.clamp(
        (1 - Math.abs(ridgeNoise)) * 0.66
          + (1 - Math.abs(ridgeDetail)) * 0.23
          + (1 - Math.abs(ridgeRuggedness)) * 0.11,
        0,
        1
      );
      const valleyNoise = this.noise(
        kmX * frequency(p.regionalFrequency * 1.35) + warpX * 0.8,
        kmZ * frequency(p.regionalFrequency * 1.35) + warpZ * 0.8,
        0x9e37
      );
      const valleySignal = 1 - THREE.MathUtils.smoothstep(Math.abs(valleyNoise), 0.035, 0.22);
      const mountainRegionNoise = this.noise(
        kmX * frequency(p.continentalFrequency * 0.9) + warpX * 0.45,
        kmZ * frequency(p.continentalFrequency * 0.9) + warpZ * 0.45,
        0x93c5
      );
      const detailNoise = this.noise(kmX * frequency(p.detailFrequency), kmZ * frequency(p.detailFrequency), 0xbb67);
      const isSpawnIsland = p.spawnLand && p.hydro >= 1 && p.waterAllowed;
      const spawnRadiusMetres = isSpawnIsland ? Math.max(1000, Number(p.spawnLand.radius_km || 500) * 1000) : 0;
      const spawnLandInfluence = isSpawnIsland ? THREE.MathUtils.smoothstep(spawnRadiusMetres - Math.hypot(x, z), -spawnRadiusMetres * 0.08, spawnRadiusMetres * 0.08) : 0;
      // Build a continuous signed coastline. The previous binary ocean/land
      // branch put a fixed positive elevation on one side of the threshold and
      // a deep negative value on the other, creating cliff-like shorelines.
      const coastSpan = Math.max(0.12, Math.min(0.45, (1 - waterThreshold) * 0.42));
      const signedCoast = waterThreshold - continental;
      const proceduralLandSignal = !p.waterAllowed
        ? 1
        : THREE.MathUtils.smoothstep(signedCoast, 0, coastSpan);
      const proceduralOceanSignal = p.waterAllowed
        ? THREE.MathUtils.smoothstep(-signedCoast, 0, Math.max(0.08, 1 - waterThreshold))
        : 0;
      const geographySample = this.geographyAt(x, z);
      // The server's hex classification owns macro land/ocean placement.
      // Procedural continental noise remains the fallback beyond the supplied
      // map, while a narrow feather keeps neighbouring hex boundaries usable.
      const geographyFeather = 2200;
      const geographyLandSignal = geographySample
        ? THREE.MathUtils.smoothstep(
            geographySample.edgeDistance * (geographySample.cell.water ? -1 : 1),
            -geographyFeather,
            geographyFeather
          )
        : proceduralLandSignal;
      const landSignal = p.waterAllowed ? geographyLandSignal : 1;
      const oceanSignal = p.waterAllowed ? 1 - landSignal : 0;
      const islandLandSignal = p.hydro >= 1 ? spawnLandInfluence : 0;
      const blendedLandSignal = Math.max(landSignal, islandLandSignal);
      if (p.waterAllowed && landSignal < 0.5 && islandLandSignal < 0.5) {
        const depth = p.oceanDepthMetres * Math.max(oceanSignal, proceduralOceanSignal * 0.15);
        const seabedVariation = region * 1.4 + detailNoise * 0.35;
        return Math.min(-0.05, -depth + seabedVariation * Math.max(oceanSignal, 0.15));
      }
      const mountainRegion = THREE.MathUtils.smoothstep(mountainRegionNoise, -0.42, 0.48);
      const mountainSignal = Math.pow(
        THREE.MathUtils.smoothstep(ridges, Math.max(0.52, p.mountainThreshold - 0.18), 0.96),
        1.42
      ) * mountainRegion;
      const hillSignal = THREE.MathUtils.smoothstep(region, -0.48, 0.58);
      const atmosphereFactor = p.atmosphere >= 10 ? 0.72 : (p.atmosphere <= 1 ? 1.18 : 1);
      // Build a continuous elevation field: broad continental shoulders, rolling
      // regional hills, then narrower ridge systems. Signed noise is retained
      // in the first two layers so valleys remain visible instead of forming
      // thresholded plateaus. Small detail is deliberately subordinate.
      const plains = broadRelief * p.hillHeightMetres * 0.34;
      const hills = region * p.hillHeightMetres * 0.82
        + hillSignal * p.hillHeightMetres * 0.22;
      const rollingDetail = subRegion * p.hillHeightMetres * 0.24;
      const valleyCarve = valleySignal * p.hillHeightMetres * 0.20
        + valleySignal * mountainSignal * p.mountainHeightMetres * 0.08;
      // Give mountain belts a broad foothill shoulder before the stronger
      // ridge uplift, so peaks rise visibly above the surrounding hills.
      const mountainShoulder = mountainRegion * p.mountainHeightMetres * 0.18;
      const mountains = mountainShoulder
        + mountainSignal * p.mountainHeightMetres * atmosphereFactor;
      const detail = detailNoise * Math.min(4, p.hillHeightMetres * 0.12);
      const coastalBase = p.hillHeightMetres * 0.42 * blendedLandSignal;
      const landRelief = (plains + hills + rollingDetail + mountains + detail - valleyCarve) * blendedLandSignal;
      // Elevation approaches sea level smoothly at the shoreline instead of
      // snapping to a fixed-height land plateau.
      return Math.max(0, coastalBase + landRelief);
    };
    this.planetRadiusMetres = planetRadiusKm * 1000;
    this.groundHeightAt = (x, z) => this.surfaceHeightAt(Number(x) || 0, Number(z) || 0);

    this.disposeCurrent();
    this.terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true, wireframe: this.wireframe });
    // Animated shallow waves with live sky reflection; distant wave motion fades out.
    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uUnderwater: { value: 0 },
        uSunDirection: { value: new THREE.Vector3(-0.42, 0.82, 0.38).normalize() },
        uSkyReflection: { value: null }, uReflectionReady: { value: 0 }, uTime: { value: 0 }
      },
      vertexShader: `attribute float depth;
        uniform float uTime;
        varying float vDepth; varying vec3 vWorld; varying vec3 vNormal;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          float waveFade = 1.0 - smoothstep(1400.0, 4200.0, distance(cameraPosition, world.xyz));
          float p1 = world.x * 0.055 + uTime * 0.82;
          float p2 = world.z * 0.039 - uTime * 0.61;
          float p3 = (world.x + world.z) * 0.022 + uTime * 0.43;
          world.y += (sin(p1) * 0.62 + sin(p2) * 0.38 + sin(p3) * 0.22) * waveFade;
          float dx = (cos(p1) * 0.0341 + cos(p3) * 0.00484) * waveFade;
          float dz = (cos(p2) * 0.01482 + cos(p3) * 0.00484) * waveFade;
          vNormal = normalize(vec3(-dx, 1.0, -dz));
          vDepth = depth; vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
        fragmentShader: `uniform float uUnderwater;
        uniform samplerCube uSkyReflection; uniform float uReflectionReady;
        varying float vDepth; varying vec3 vWorld; varying vec3 vNormal;
        void main() {
          if (vDepth <= 0.02) discard;
          // Fade water coverage through the first few metres below sea level,
          // so the water edge meets the existing sandy beach band gradually.
          float shorelineCoverage = smoothstep(0.05, 2.8, vDepth);
          float depthFactor = smoothstep(0.0, 42.0, vDepth);
          vec3 shallowWater = vec3(0.026, 0.115, 0.125);
          vec3 deepWater = vec3(0.004, 0.012, 0.025);
          vec3 absorption = mix(shallowWater, deepWater, depthFactor);
          vec3 normal = normalize(vNormal);
          vec3 viewDirection = normalize(cameraPosition - vWorld);
          vec3 reflectedSky = textureCube(uSkyReflection, reflect(-viewDirection, normal)).rgb;
          float fresnel = 0.035 + 0.965 * pow(1.0 - max(dot(normal, viewDirection), 0.0), 5.0);
          vec3 waterColor = mix(absorption, reflectedSky, fresnel * uReflectionReady);
          float opacity = mix(0.40, 0.86, depthFactor) * shorelineCoverage;
          opacity = mix(opacity, 0.18 * shorelineCoverage, uUnderwater);
          waterColor = mix(waterColor, vec3(0.015, 0.045, 0.06), uUnderwater * 0.55);
          gl_FragColor = vec4(waterColor, opacity);
        }`
    });
    const group = new THREE.Group();
    group.name = 'CORE_Environment';
    this.environmentGroup = this.mesh = group;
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
    beacon.position.y = this.surfaceHeightAt(0, 0);
    group.add(beacon);
    this.referenceGroup = beacon;

    this.metrics = {
      vertices: 0, triangles: 0, segments: this.segments, detailLevel,
      minElevation: 0, maxElevation: 0, planetRadiusKm,
      playableWidthMetres: this.chunkWidth * (this.chunkRadius * 2 + 1),
      chunkWidthMetres: this.chunkWidth, loadedWidthMetres: 0, loadedChunks: 0,
      referenceMarkerHeight: 5.55, unit: 'metre', seed: seedText,
      terrainGeneratorVersion: Number(definition.generator?.version ?? 0),
      uwp: String(world.uwp ?? ''),
      hydrographicsFraction: p.hydro,
      atmosphereCode: p.atmosphere,
      model: 'core_domain_warped_fractal_terrain_v3',
      distantRings: 6, horizonDistanceMetres: 160000
    };
    this.updateStreaming(0, 0);
    return this.metrics;
  }

  update(timeSeconds) {
    if (this.waterMaterial?.uniforms?.uTime) {
      this.waterMaterial.uniforms.uTime.value = Number(timeSeconds) || 0;
    }
  }

  setWireframe(enabled) {
    this.wireframe = Boolean(enabled);
    if (this.terrainMaterial) this.terrainMaterial.wireframe = this.wireframe;
  }

  dispose() { this.disposeCurrent(); }
}
