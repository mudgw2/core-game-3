import * as THREE from 'three';

/**
 * Generates the playable local surface around CORE's deterministic landing site.
 * Render coordinates are local metres (1 unit = 1 metre). Planetary radius and
 * geographic identity remain authoritative metadata; they are not sent to the GPU
 * as enormous vertex coordinates.
 */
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
    this.sampleSize=6000;
    this.groundHeightAt=(x,z)=>0;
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
    n=Math.imul(n^Math.imul(z|0,668265263),374761393);
    n^=n>>>15;n=Math.imul(n,2246822519);n^=n>>>13;
    return (n>>>0)/4294967295;
  }

  noise(x,z,frequency,seed) {
    const sx=x/this.sampleSize*frequency+37.2;
    const sz=z/this.sampleSize*frequency-19.4;
    const ix=Math.floor(sx),iz=Math.floor(sz);
    const fx=sx-ix,fz=sz-iz;
    const ux=fx*fx*(3-2*fx),uz=fz*fz*(3-2*fz);
    const a=this.lattice(ix,0,iz,seed)*2-1;
    const b=this.lattice(ix+1,0,iz,seed)*2-1;
    const c=this.lattice(ix,0,iz+1,seed)*2-1;
    const d=this.lattice(ix+1,0,iz+1,seed)*2-1;
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a,b,ux),THREE.MathUtils.lerp(c,d,ux),uz);
  }

  fractal(x,z,frequency,seed) {
    let total=0,weight=1,norm=0,scale=frequency;
    for(let octave=0;octave<5;octave++){
      total+=this.noise(x,z,scale,seed+octave*7919)*weight;
      norm+=weight;weight*=.5;scale*=2.03;
    }
    return total/norm;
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
    if(!world||!geography||!definition)throw new Error('Local terrain requires authoritative world, geography, and terrain records.');
    const params=definition.generator?.parameters??{};
    const seedText=String(definition.world?.terrain_seed??'');
    if(!seedText)throw new Error('Authoritative terrain seed is missing.');
    const planetRadiusKm=Number(definition.world?.radius_km??geography.planet?.radius_km??0);
    if(!(planetRadiusKm>0))throw new Error('Authoritative planetary radius is invalid.');

    const detailLevel=THREE.MathUtils.clamp(Math.round(Number(detail)||5),2,8);
    const seed=this.seedNumber(seedText);
    const waterAllowed=Boolean(params.surface_water_allowed);
    const hydro=THREE.MathUtils.clamp(Number(params.hydrographics_fraction)||0,0,1);
    const hasSpawn=params.spawn_land?.model==='generated_starter_island';
    const segments=64+detailLevel*16;
    const size=this.sampleSize;
    const half=size/2;
    const positions=new Float32Array((segments+1)*(segments+1)*3);
    const colors=new Float32Array(positions.length);
    const indices=[];
    const color=new THREE.Color();
    let waterVertices=0,landVertices=0,minElevation=Infinity,maxElevation=-Infinity;
    let starterVertices=0,plains=0,hills=0,mountains=0;
    const heights=new Float32Array((segments+1)*(segments+1));

    const sample=(x,z)=>{
      const broad=this.fractal(x,z,1.8,seed+101);
      const regional=this.fractal(x,z,5.2,seed+211);
      const ridge=this.fractal(x,z,13.5,seed+307);
      const detailNoise=this.fractal(x,z,32,seed+401);
      const coastNoise=this.fractal(x,z,2.7,seed+503);
      const distance=Math.hypot(x,z);
      const coastRadius=hasSpawn?1550:1450;
      const coast=waterAllowed&&hydro>.02&&distance>coastRadius+coastNoise*250;
      let elevation,type;
      if(coast){
        elevation=-13-Math.max(0,broad)*9;
        type='water';
      }else{
        const continental=hasSpawn?1:Math.max(.25,1-distance/4200);
        const rolling=Math.max(0,broad*.5+regional*.5);
        const peak=Math.max(0,ridge-.22);
        elevation=7+rolling*30+peak*125+detailNoise*5;
        elevation*=continental;
        if(hasSpawn&&distance<coastRadius)starterVertices++;
        if(peak>.32){type='mountains';mountains++;}
        else if(rolling>.16){type='hills';hills++;}
        else{type='plains';plains++;}
      }
      return {elevation,type};
    };

    for(let row=0;row<=segments;row++){
      const z=-half+(row/segments)*size;
      for(let col=0;col<=segments;col++){
        const x=-half+(col/segments)*size;
        const index=row*(segments+1)+col;
        const sampleValue=sample(x,z);
        const elevation=sampleValue.elevation;
        heights[index]=elevation;
        positions[index*3]=x;positions[index*3+1]=elevation;positions[index*3+2]=z;
        if(sampleValue.type==='water'){
          color.setHex(0x526f83);waterVertices++;
        }else if(sampleValue.type==='mountains'){
          color.setHex(0x88877e);landVertices++;
        }else if(sampleValue.type==='hills'){
          color.setHex(0x8b8965);landVertices++;
        }else{
          color.setHex(hasSpawn?0x72966d:0x66845f);landVertices++;
        }
        colors[index*3]=color.r;colors[index*3+1]=color.g;colors[index*3+2]=color.b;
        minElevation=Math.min(minElevation,elevation);maxElevation=Math.max(maxElevation,elevation);
      }
    }
    for(let row=0;row<segments;row++){
      for(let col=0;col<segments;col++){
        const a=row*(segments+1)+col,b=a+1,c=a+segments+1,d=c+1;
        indices.push(a,c,b,b,c,d);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:0,wireframe,flatShading:true});
    const terrainMesh=new THREE.Mesh(geometry,material);
    terrainMesh.name='CORE_Spherical_Terrain';terrainMesh.receiveShadow=true;terrainMesh.castShadow=false;

    const group=new THREE.Group();group.name='CORE_Local_Playable_World';group.add(terrainMesh);
    this.disposeCurrent();this.scene.add(group);
    this.mesh=group;this.terrainGeometry=geometry;this.terrainMaterial=material;
    this.groundHeightAt=(x,z)=>sample(x,z).elevation;

    if(waterAllowed&&hydro>.02){
      const oceanGeometry=new THREE.PlaneGeometry(size,size,1,1);
      oceanGeometry.rotateX(-Math.PI/2);
      const oceanMaterial=new THREE.MeshStandardMaterial({color:0x24516c,roughness:.32,metalness:.08});
      const ocean=new THREE.Mesh(oceanGeometry,oceanMaterial);
      ocean.name='CORE_Planetary_Ocean';ocean.position.y=-17;ocean.receiveShadow=true;
      group.add(ocean);this.oceanGeometry=oceanGeometry;this.oceanMaterial=oceanMaterial;
    }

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
    beacon.position.set(0,this.groundHeightAt(0,0),0);
    this.referenceGroup=beacon;this.scene.add(beacon);

    const total=(segments+1)*(segments+1);
    this.metrics={
      vertices:total,triangles:segments*segments*2,minElevation,maxElevation,
      waterVertexFraction:waterVertices/total,landVertexFraction:landVertices/total,
      waterVertices,landVertices,segments,detailLevel,detailStrength:(detailLevel-2)/6,
      seed:seedText,planetRadiusKm,planetRadiusMetres:planetRadiusKm*1000,
      elevationByType:{water:waterVertices,plains,hills,mountains,starter_island:starterVertices},
      renderRadius:size/2,playableWidthMetres:size,referenceMarkerHeight:5.4,
      unit:'metre',model:'local_tangent_playable_region'
    };
    return this.metrics;
  }

  setWireframe(value){if(this.terrainMaterial)this.terrainMaterial.wireframe=Boolean(value);}
  dispose(){this.disposeCurrent();}
}
