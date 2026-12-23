import * as THREE from 'three';

export class SphericalTerrainGenerator {
  constructor(scene) {
    this.scene=scene;
    this.mesh=null;
    this.terrainGeometry=null;
    this.terrainMaterial=null;
    this.oceanGeometry=null;
    this.oceanMaterial=null;
    this.referenceGroup=null;
    this.metrics=null;
  }

  seedNumber(text) {
    let value=2166136261;
    for(const char of String(text)) value=Math.imul(value^char.charCodeAt(0),16777619);
    return value>>>0;
  }

  lattice(x,y,z,seed) {
    let n=seed;
    n=Math.imul(n^Math.imul(x|0,374761393),668265263);
    n=Math.imul(n^Math.imul(y|0,2246822519),3266489917);
    n=Math.imul(n^Math.imul(z|0,  668265263),374761393);
    n^=n>>>15;n=Math.imul(n,2246822519);n^=n>>>13;
    return (n>>>0)/4294967295;
  }

  noise3(x,y,z,seed) {
    const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
    const fx=x-ix,fy=y-iy,fz=z-iz;
    const sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy),sz=fz*fz*(3-2*fz);
    const a=this.lattice(ix,iy,iz,seed),b=this.lattice(ix+1,iy,iz,seed);
    const c=this.lattice(ix,iy+1,iz,seed),d=this.lattice(ix+1,iy+1,iz,seed);
    const e=this.lattice(ix,iy,iz+1,seed),f=this.lattice(ix+1,iy,iz+1,seed);
    const g=this.lattice(ix,iy+1,iz+1,seed),h=this.lattice(ix+1,iy+1,iz+1,seed);
    const x0=THREE.MathUtils.lerp(a,b,sx),x1=THREE.MathUtils.lerp(c,d,sx);
    const x2=THREE.MathUtils.lerp(e,f,sx),x3=THREE.MathUtils.lerp(g,h,sx);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(x0,x1,sy),THREE.MathUtils.lerp(x2,x3,sy),sz);
  }

  fractal(direction,frequency,seed) {
    let total=0,weight=1,norm=0,scale=Math.max(.1,frequency)*4;
    for(let octave=0;octave<5;octave++){
      total+=(this.noise3(direction.x*scale,direction.y*scale,direction.z*scale,seed+octave*7919)*2-1)*weight;
      norm+=weight;weight*=.5;scale*=2.01;
    }
    return total/norm;
  }

  mapCells(geography) {
    const map=geography?.map;
    if(!map?.hexes?.length)return null;
    const cells=new Map();
    for(const cell of map.hexes)cells.set(cell.q+':'+cell.r,Boolean(cell.water));
    return {cells,columns:Number(map.columns),rows:Number(map.rows)};
  }

  isWater(direction,map) {
    if(!map)return false;
    const latitude=Math.asin(THREE.MathUtils.clamp(direction.y,-1,1));
    const longitude=Math.atan2(direction.z,direction.x);
    const q=Math.min(map.columns-1,Math.max(0,Math.floor((longitude/(Math.PI*2)+.5)*map.columns)));
    const equalAreaRow=(1-Math.sin(latitude))*.5;
    const r=Math.min(map.rows-1,Math.max(0,Math.floor(equalAreaRow*map.rows)));
    return map.cells.get(q+':'+r)??false;
  }

  insideSpawnIsland(direction,spawn,planetRadiusKm) {
    if(!spawn)return false;
    const lat=THREE.MathUtils.degToRad(Number(spawn.latitude)||0);
    const lon=THREE.MathUtils.degToRad(Number(spawn.longitude)||0);
    const center=new THREE.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon));
    const angle=Math.acos(THREE.MathUtils.clamp(direction.dot(center),-1,1));
    return angle*planetRadiusKm<=Number(spawn.radius_km||0);
  }

  disposeCurrent() {
    if(this.mesh)this.scene.remove(this.mesh);
    this.terrainGeometry?.dispose();this.terrainMaterial?.dispose();
    this.oceanGeometry?.dispose();this.oceanMaterial?.dispose();
    if(this.referenceGroup){
      this.scene.remove(this.referenceGroup);
      this.referenceGroup.traverse(object=>{
        object.geometry?.dispose();
        if(Array.isArray(object.material))object.material.forEach(material=>material.dispose());
        else object.material?.dispose();
      });
    }
    this.mesh=null;this.terrainGeometry=null;this.terrainMaterial=null;
    this.oceanGeometry=null;this.oceanMaterial=null;this.referenceGroup=null;
  }

  generate({worldData,detail=2,wireframe=false}) {
    const world=worldData?.world;
    const geography=worldData?.geography;
    const definition=worldData?.terrain;
    if(!world||!geography||!definition)throw new Error('Spherical terrain requires authoritative world, geography, and terrain records.');
    const params=definition.generator?.parameters??{};
    const seedText=String(definition.world?.terrain_seed??'');
    if(!seedText)throw new Error('Authoritative terrain seed is missing.');
    const planetRadiusKm=Number(definition.world?.radius_km??geography.planet?.radius_km??0);
    if(!(planetRadiusKm>0))throw new Error('Authoritative planetary radius is invalid.');

    // Gameplay coordinates use metres: 1 Three.js unit = 1 metre.
    // Keep the authoritative planetary radius; never substitute a display-sized sphere.
    const radius=planetRadiusKm*1000;
    const detailLevel=THREE.MathUtils.clamp(Math.round(Number(detail)||5),2,8);
    const detailStrength=(detailLevel-2)/6;
    const segments=64+detailLevel*18;
    const seed=this.seedNumber(seedText);
    const map=this.mapCells(geography);
    const spawn=params.spawn_land?.model==='generated_starter_island'?params.spawn_land:null;
    const waterAllowed=Boolean(params.surface_water_allowed);
    const elevationScale=(Number(params.elevation_scale_km)||planetRadiusKm*.0075)*1000*Number(params.relief_exaggeration||2.5);
    const oceanDepth=(Number(params.ocean_depth_scale_km)||planetRadiusKm*.0028)*1000;
    const continentalFrequency=Number(params.continental_frequency)||1.6;
    const regionalFrequency=Number(params.regional_frequency)||3;
    const mountainFrequency=Number(params.mountain_frequency)||11;
    const detailFrequency=Number(params.detail_frequency)||24;
    const mountainThreshold=Number(params.mountain_threshold)||.82;
    const hillThreshold=Number(params.hill_threshold)||.58;
    const warpStrength=Number(params.domain_warp_strength)||.22;

    const geometry=new THREE.SphereGeometry(radius,segments*2,segments);
    const positions=geometry.getAttribute('position');
    const colors=new Float32Array(positions.count*3);
    const direction=new THREE.Vector3();
    const color=new THREE.Color();
    let minElevation=Infinity,maxElevation=-Infinity,waterVertices=0,landVertices=0;
    let referencePoint=null,referenceScore=-Infinity;
    const referenceDirection=new THREE.Vector3(.52,.46,.72).normalize();
    const elevationByType={water:0,plains:0,hills:0,mountains:0,starter_island:0};

    for(let i=0;i<positions.count;i++){
      direction.fromBufferAttribute(positions,i).normalize();
      const isSpawn=this.insideSpawnIsland(direction,spawn,planetRadiusKm);
      const water=waterAllowed&&this.isWater(direction,map)&&!isSpawn;
      const warpX=this.fractal(direction,continentalFrequency*.7,seed+101);
      const warpY=this.fractal(direction,continentalFrequency*.7,seed+211);
      const warped=direction.clone().add(new THREE.Vector3(warpX,warpY,this.fractal(direction,continentalFrequency*.7,seed+307)).multiplyScalar(warpStrength)).normalize();
      const continental=this.fractal(warped,continentalFrequency,seed+401);
      const regional=this.fractal(warped,regionalFrequency,seed+503);
      const mountain=this.fractal(warped,mountainFrequency,seed+601);
      const mediumNoise=this.fractal(warped,mountainFrequency*(1.35+detailStrength*.45),seed+701);
      const detailNoise=this.fractal(warped,detailFrequency*(.65+detailStrength*.65),seed+809);
      let elevation,type;

      if(water){
        elevation=-oceanDepth*(.55+Math.max(0,continental)*.45);
        type='water';waterVertices++;elevationByType.water++;
        color.setHex(0x536f83);
      }else{
        landVertices++;
        const base=Math.max(.025,(continental*.62+regional*.38+.34))*elevationScale*.42;
        const hill=Math.max(0,mountain-hillThreshold)*elevationScale*1.15;
        const peak=Math.max(0,mountain-mountainThreshold)*elevationScale*3.2;
        elevation=Math.max(elevationScale*.08,
          base+hill+peak+
          mediumNoise*elevationScale*(.04+detailStrength*.18)+
          detailNoise*elevationScale*(.025+detailStrength*.42));
        if(isSpawn){elevation=Math.max(elevation,elevationScale*.12);type='starter_island';elevationByType.starter_island++;}
        else if(mountain>mountainThreshold){type='mountains';color.setHex(0x85877e);elevationByType.mountains++;}
        else if(mountain>hillThreshold){type='hills';color.setHex(0x8c8666);elevationByType.hills++;}
        else{type='plains';color.setHex(0x66835d);elevationByType.plains++;}
        if(type==='starter_island')color.setHex(0x6f936c);
      }
      const radial=radius+elevation;
      if(!water){
        const score=direction.dot(referenceDirection);
        if(score>referenceScore){referenceScore=score;referencePoint=direction.clone().multiplyScalar(radial);}
      }
      positions.setXYZ(i,direction.x*radial,direction.y*radial,direction.z*radial);
      colors[i*3]=color.r;colors[i*3+1]=color.g;colors[i*3+2]=color.b;
      minElevation=Math.min(minElevation,elevation);maxElevation=Math.max(maxElevation,elevation);
    }
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94,metalness:.015,wireframe,flatShading:false});
    const terrainMesh=new THREE.Mesh(geometry,material);
    terrainMesh.name='CORE_Spherical_Terrain';terrainMesh.receiveShadow=true;terrainMesh.castShadow=false;

    const oceanGeometry=new THREE.SphereGeometry(radius,segments*2,segments);
    const oceanMaterial=new THREE.MeshStandardMaterial({color:0x24516c,roughness:.3,metalness:.12,transparent:false});
    const oceanMesh=new THREE.Mesh(oceanGeometry,oceanMaterial);
    oceanMesh.name='CORE_Planetary_Ocean';oceanMesh.receiveShadow=true;oceanMesh.castShadow=false;
    oceanMesh.visible=waterAllowed&&Number(params.hydrographics_fraction)>0;
    oceanMesh.renderOrder=0;terrainMesh.renderOrder=1;

    const group=new THREE.Group();group.name='CORE_Spherical_World';group.add(oceanMesh,terrainMesh);
    this.disposeCurrent();this.scene.add(group);
    this.mesh=group;this.terrainGeometry=geometry;this.terrainMaterial=material;
    this.oceanGeometry=oceanGeometry;this.oceanMaterial=oceanMaterial;

    if(referencePoint){
      const beacon=new THREE.Group();beacon.name='CORE_Scale_Reference_Beacon';
      const baseMaterial=new THREE.MeshStandardMaterial({color:0xc7ad78,metalness:.72,roughness:.34});
      const mastMaterial=new THREE.MeshStandardMaterial({color:0xd9e1dc,metalness:.78,roughness:.28});
      const lightMaterial=new THREE.MeshStandardMaterial({color:0xffd58a,emissive:0xc78328,emissiveIntensity:1.8,roughness:.25});
      const base=new THREE.Mesh(new THREE.CylinderGeometry(1.55,1.8,.42,12),baseMaterial);
      base.position.y=.21;beacon.add(base);
      const mast=new THREE.Mesh(new THREE.CylinderGeometry(.22,.3,3.8,8),mastMaterial);
      mast.position.y=2.32;beacon.add(mast);
      const beaconLight=new THREE.Mesh(new THREE.SphereGeometry(.85,12,8),lightMaterial);
      beaconLight.position.y=4.55;beacon.add(beaconLight);
      const radial=referencePoint.clone().normalize();
      beacon.position.copy(referencePoint);
      beacon.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),radial);
      this.referenceGroup=beacon;this.scene.add(beacon);
    }

    const total=positions.count;
    this.metrics={
      vertices:total,triangles:segments*segments*4,minElevation,maxElevation,
      waterVertexFraction:waterVertices/total,landVertexFraction:landVertices/total,
      waterVertices,landVertices,segments,detailLevel,detailStrength,seed:seedText,planetRadiusKm,
      elevationByType,renderRadius:radius,referenceMarkerHeight:5.4,unit:'metre',detailReliefAmplitude:.065+detailStrength*.6
    };
    return this.metrics;
  }

  setWireframe(value){if(this.terrainMaterial)this.terrainMaterial.wireframe=Boolean(value);}
  dispose(){this.disposeCurrent();}
}
