import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SphericalTerrainGenerator } from '../../public/assets/js/environment/SphericalTerrain.js';

function fixture() {
  const cells=[];
  for(let r=0;r<16;r++)for(let q=0;q<20;q++)cells.push({q,r,water:r<8});
  return {
    world:{id:'WLD-TEST',seed:'WLD-TEST',size:5,uwp:'B59A31F0',type:'terrestrial'},
    environment:{solid_surface:true,surface_water_allowed:true,surface_hydrographics_fraction:.5},
    geography:{planet:{radius_km:4000},map:{columns:20,rows:16,hexes:cells}},
    terrain:{world:{terrain_seed:'a'.repeat(64),radius_km:4000},generator:{parameters:{
      surface_water_allowed:true,hydrographics_fraction:.5,elevation_scale_km:30,relief_exaggeration:2.5,
      ocean_depth_scale_km:11,continental_frequency:1.6,regional_frequency:3,mountain_frequency:11,
      detail_frequency:24,domain_warp_strength:.22,mountain_threshold:.82,hill_threshold:.58,spawn_land:null
    }}}
  };
}

test('spherical terrain is deterministic for identical authoritative world data',()=>{
  const sceneA=new THREE.Scene(),sceneB=new THREE.Scene();
  const a=new SphericalTerrainGenerator(sceneA),b=new SphericalTerrainGenerator(sceneB);
  const metricsA=a.generate({worldData:fixture(),detail:2});
  const metricsB=b.generate({worldData:fixture(),detail:2});
  const positionsA=a.terrainGeometry.getAttribute('position').array;
  const positionsB=b.terrainGeometry.getAttribute('position').array;
  assert.equal(metricsA.vertices,metricsB.vertices);
  assert.deepEqual(Array.from(positionsA),Array.from(positionsB));
  assert.equal(metricsA.seed,'a'.repeat(64));
  a.dispose();b.dispose();
});

test('spherical terrain uses authoritative geographic water cells and creates a separate ocean shell',()=>{
  const generator=new SphericalTerrainGenerator(new THREE.Scene());
  const metrics=generator.generate({worldData:fixture(),detail:2});
  assert.ok(metrics.waterVertexFraction>.35&&metrics.waterVertexFraction<.65);
  assert.ok(metrics.landVertexFraction>.35&&metrics.landVertexFraction<.65);
  assert.ok(generator.mesh.getObjectByName('CORE_Planetary_Ocean'));
  assert.ok(generator.mesh.getObjectByName('CORE_Spherical_Terrain'));
  assert.ok(generator.scene.getObjectByName('CORE_Scale_Reference_Beacon'));
  const positions=generator.terrainGeometry.getAttribute('position');
  for(let i=0;i<positions.count;i+=97){
    const radius=Math.hypot(positions.getX(i),positions.getY(i),positions.getZ(i));
    assert.ok(radius>96&&radius<108);
  }
  generator.dispose();
});

test('terrain detail setting changes both mesh density and visible relief',()=>{
  const low=new SphericalTerrainGenerator(new THREE.Scene());
  const high=new SphericalTerrainGenerator(new THREE.Scene());
  const lowMetrics=low.generate({worldData:fixture(),detail:2});
  const highMetrics=high.generate({worldData:fixture(),detail:8});
  assert.ok(highMetrics.vertices>lowMetrics.vertices);
  assert.ok(highMetrics.detailStrength>lowMetrics.detailStrength);
  assert.ok(highMetrics.detailReliefAmplitude>lowMetrics.detailReliefAmplitude);
  assert.notDeepEqual(
    Array.from(low.terrainGeometry.getAttribute('position').array),
    Array.from(high.terrainGeometry.getAttribute('position').array)
  );
  low.dispose();high.dispose();
});

test('fully hydrographic world gets deterministic generated starter land',()=>{
  const data=fixture();
  data.geography.map.hexes.forEach(cell=>{cell.water=true;});
  data.terrain.generator.parameters.hydrographics_fraction=1;
  data.terrain.generator.parameters.spawn_land={model:'generated_starter_island',latitude:0,longitude:0,radius_km:900};
  const generator=new SphericalTerrainGenerator(new THREE.Scene());
  const metrics=generator.generate({worldData:data,detail:2});
  assert.ok(metrics.elevationByType.starter_island>0);
  assert.ok(metrics.waterVertexFraction<1);
  generator.dispose();
});
