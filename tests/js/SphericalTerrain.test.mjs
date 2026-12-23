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
      detail_frequency:24,domain_warp_strength:.22,mountain_threshold:.82,hill_threshold:.58,
      spawn_land:{model:'generated_starter_island',latitude:0,longitude:0,radius_km:900}
    }}}
  };
}

test('local playable terrain is deterministic for identical authoritative world data',()=>{
  const a=new SphericalTerrainGenerator(new THREE.Scene()),b=new SphericalTerrainGenerator(new THREE.Scene());
  const metricsA=a.generate({worldData:fixture(),detail:2}),metricsB=b.generate({worldData:fixture(),detail:2});
  assert.equal(metricsA.vertices,metricsB.vertices);
  assert.deepEqual(Array.from(a.terrainGeometry.getAttribute('position').array),Array.from(b.terrainGeometry.getAttribute('position').array));
  assert.equal(metricsA.seed,'a'.repeat(64));
  a.dispose();b.dispose();
});

test('terrain is a metre-scale local region with a separate ocean surface and beacon',()=>{
  const scene=new THREE.Scene(),generator=new SphericalTerrainGenerator(scene);
  const metrics=generator.generate({worldData:fixture(),detail:2});
  assert.equal(metrics.unit,'metre');
  assert.equal(metrics.playableWidthMetres,6000);
  assert.equal(metrics.planetRadiusKm,4000);
  assert.ok(metrics.landVertexFraction>.1);
  assert.ok(metrics.waterVertexFraction>.1);
  assert.ok(generator.mesh.getObjectByName('CORE_Planetary_Ocean'));
  assert.ok(generator.mesh.getObjectByName('CORE_Spherical_Terrain'));
  assert.ok(scene.getObjectByName('CORE_Scale_Reference_Beacon'));
  const positions=generator.terrainGeometry.getAttribute('position');
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<positions.count;i++){
    minX=Math.min(minX,positions.getX(i));maxX=Math.max(maxX,positions.getX(i));
    minY=Math.min(minY,positions.getY(i));maxY=Math.max(maxY,positions.getY(i));
  }
  assert.equal(minX,-3000);assert.equal(maxX,3000);
  assert.ok(maxY-minY>20,'terrain must contain visible elevation variation');
  assert.ok(metrics.elevationByType.starter_island>0);
  generator.dispose();
});

test('terrain detail changes mesh density and generated relief',()=>{
  const low=new SphericalTerrainGenerator(new THREE.Scene()),high=new SphericalTerrainGenerator(new THREE.Scene());
  const lowMetrics=low.generate({worldData:fixture(),detail:2});
  const highMetrics=high.generate({worldData:fixture(),detail:8});
  assert.ok(highMetrics.vertices>lowMetrics.vertices);
  assert.ok(highMetrics.triangles>lowMetrics.triangles);
  assert.notDeepEqual(Array.from(low.terrainGeometry.getAttribute('position').array),Array.from(high.terrainGeometry.getAttribute('position').array));
  low.dispose();high.dispose();
});

test('airless dry worlds generate land without an ocean shell',()=>{
  const data=fixture();
  data.terrain.generator.parameters.surface_water_allowed=false;
  data.terrain.generator.parameters.hydrographics_fraction=0;
  const generator=new SphericalTerrainGenerator(new THREE.Scene());
  const metrics=generator.generate({worldData:data,detail:3});
  assert.equal(metrics.waterVertexFraction,0);
  assert.equal(generator.mesh.getObjectByName('CORE_Planetary_Ocean'),undefined);
  assert.ok(metrics.landVertexFraction>0.99);
  generator.dispose();
});
