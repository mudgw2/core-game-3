import * as THREE from 'three';

/**
 * Stage-one environment foundation.
 * Coordinates are local metres: the preview is a 600 m x 600 m playable
 * region. Planetary radius remains metadata and is never used as a render scale.
 */
export class SphericalTerrainGenerator {
  constructor(scene) {
    this.scene = scene;
    this.mesh = null;
    this.terrainGeometry = null;
    this.terrainMaterial = null;
    this.referenceGroup = null;
    this.metrics = null;
    this.groundHeightAt = () => 0;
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
    if (this.mesh) this.scene.remove(this.mesh);
    this.terrainGeometry?.dispose();
    this.terrainMaterial?.dispose();
    if (this.referenceGroup) {
      this.scene.remove(this.referenceGroup);
      this.referenceGroup.traverse(object => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
        else object.material?.dispose();
      });
    }
    this.mesh = null;
    this.terrainGeometry = null;
    this.terrainMaterial = null;
    this.referenceGroup = null;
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
    const segments = 48 + detailLevel * 12;
    const width = 600;
    const half = width / 2;
    const seed = this.hash(seedText);
    const positions = new Float32Array((segments + 1) * (segments + 1) * 3);
    const colors = new Float32Array(positions.length);
    const indices = [];
    let minElevation = Infinity;
    let maxElevation = -Infinity;

    const sample = (x, z) => {
      const broad = this.noise(x * .72, z * .72, seed);
      const ridge = Math.max(0, Math.abs(this.noise(x * 1.6, z * 1.6, seed + 71)) - 5);
      return broad + ridge * .55;
    };

    const low = new THREE.Color(0x647b59);
    const mid = new THREE.Color(0x8c8968);
    const high = new THREE.Color(0xb0aaa0);
    const color = new THREE.Color();
    for (let row = 0; row <= segments; row++) {
      const z = -half + row / segments * width;
      for (let col = 0; col <= segments; col++) {
        const x = -half + col / segments * width;
        const index = row * (segments + 1) + col;
        const y = sample(x, z);
        positions[index * 3] = x;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = z;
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
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1, metalness: 0, flatShading: true, wireframe
    });
    const terrain = new THREE.Mesh(geometry, material);
    terrain.name = 'CORE_Terrain';
    terrain.receiveShadow = true;
    terrain.castShadow = true;

    const group = new THREE.Group();
    group.name = 'CORE_Environment';
    group.add(terrain);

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
    beacon.position.y = sample(0, 0);
    group.add(beacon);

    this.disposeCurrent();
    this.scene.add(group);
    this.mesh = group;
    this.terrainGeometry = geometry;
    this.terrainMaterial = material;
    this.referenceGroup = beacon;
    this.groundHeightAt = sample;
    this.metrics = {
      vertices: positions.length / 3,
      triangles: segments * segments * 2,
      segments,
      detailLevel,
      minElevation,
      maxElevation,
      planetRadiusKm,
      playableWidthMetres: width,
      referenceMarkerHeight: 5.55,
      unit: 'metre',
      seed: seedText,
      model: 'stage_one_local_terrain'
    };
    return this.metrics;
  }

  setWireframe(enabled) {
    if (this.terrainMaterial) this.terrainMaterial.wireframe = Boolean(enabled);
  }

  dispose() {
    this.disposeCurrent();
  }
}
