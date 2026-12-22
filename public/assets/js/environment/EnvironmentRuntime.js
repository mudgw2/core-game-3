import * as THREE from 'three';
import { SphericalTerrainGenerator } from './SphericalTerrain.js';

export class WeatherSystem {
  constructor(scene) { this.scene=scene;this.points=null;this.geometry=null;this.material=null;this.positions=null;this.velocities=[];this.type='clear';this.wind=0; }
  set(type,wind) {
    this.type=type;this.wind=wind;
    if(this.points){this.scene.remove(this.points);this.geometry.dispose();this.material.dispose();this.points=null;}
    this.velocities=[];
    if(type==='clear')return;
    const count=type==='rain'?2200:1100;this.positions=new Float32Array(count*3);
    for(let i=0;i<count;i++){
      this.positions[i*3]=(Math.random()-.5)*220;this.positions[i*3+1]=Math.random()*85+5;this.positions[i*3+2]=(Math.random()-.5)*220;
      this.velocities.push(type==='rain'?-(18+Math.random()*15):-(2+Math.random()*3));
    }
    this.geometry=new THREE.BufferGeometry();this.geometry.setAttribute('position',new THREE.BufferAttribute(this.positions,3));
    this.material=new THREE.PointsMaterial({color:type==='rain'?0xa9c7d4:0xf0f3ed,size:type==='rain'?.42:1.05,transparent:true,opacity:type==='rain'?.62:.86,sizeAttenuation:true});
    this.points=new THREE.Points(this.geometry,this.material);this.points.name='EnvironmentWeatherParticles';this.scene.add(this.points);
  }
  update(delta) {
    if(!this.points)return;
    const attr=this.geometry.attributes.position;
    for(let i=0;i<this.velocities.length;i++){
      const k=i*3;this.positions[k]+=this.wind*.22*delta;this.positions[k+1]+=this.velocities[i]*delta;
      if(this.positions[k+1]<0){this.positions[k+1]=85+Math.random()*15;this.positions[k]=(Math.random()-.5)*220;this.positions[k+2]=(Math.random()-.5)*220;}
      if(this.positions[k]>115)this.positions[k]=-115;
    }
    attr.needsUpdate=true;
  }
  dispose(){if(this.points)this.scene.remove(this.points);this.geometry?.dispose();this.material?.dispose();}
}

export class EnvironmentRuntime {
  constructor({physics=null,worldData=null}={}) {
    this.physics=physics;
    this.worldData=worldData;
    this.host=document.getElementById('environment-canvas');this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(52,1,.1,900);
    this.renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1;
    this.host.append(this.renderer.domElement);
    this.terrain=new SphericalTerrainGenerator(this.scene);this.weather=new WeatherSystem(this.scene);
    this.ambient=new THREE.HemisphereLight(0xc9d9e4,0x465044,1.35);this.scene.add(this.ambient);
    this.sun=new THREE.DirectionalLight(0xffe2b8,2.4);this.sun.position.set(-75,110,65);this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.camera.left=-140;this.sun.shadow.camera.right=140;this.sun.shadow.camera.top=140;this.sun.shadow.camera.bottom=-140;this.scene.add(this.sun);
    this.camera.position.set(105,105,145);this.camera.lookAt(0,0,0);
    this.target=new THREE.Vector3(0,0,0);this.distance=185;this.yaw=.63;this.pitch=.48;
    this.raycaster=new THREE.Raycaster();this.pointer=new THREE.Vector2();this.clock=new THREE.Clock();this.drag=null;this.disposed=false;
    this.bindControls();this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(this.host);
    this.generate();this.applyTimeOfDay();this.applyFog();this.weather.set('clear',0);this.resize();this.animate();
  }
  value(id){return document.getElementById(id).value;}
  generate(){
    const world=this.worldData?.world;
    const environment=this.worldData?.environment;
    const geography=this.worldData?.geography;
    const terrainDefinition=this.worldData?.terrain;
    const climate=this.worldData?.climate;
    if(!world||!environment||!geography||!terrainDefinition){
      document.getElementById('world-status').textContent='AUTHORITATIVE WORLD DATA REQUIRED';
      document.getElementById('terrain-readout').textContent='The spherical renderer is waiting for the CORE world-generation response.';
      return;
    }
    const metrics=this.terrain.generate({
      worldData:this.worldData,
      detail:Number(this.value('detail')),
      wireframe:document.getElementById('wireframe-enabled').checked
    });
    if(this.terrain.mesh)this.terrain.mesh.visible=Boolean(environment.solid_surface);
    const seedText=terrainDefinition.world.terrain_seed;
    document.getElementById('world-source-readout').textContent=`WORLD DATA: ${this.worldData.universe.seed} → ${this.worldData.system.name} → ${world.name} · SERVER GENERATED`;
    document.getElementById('uwp-summary').textContent=`UWP ${world.uwp} · ${world.type.replaceAll('_',' ')} · Atmosphere ${world.atmosphere} · Hydrographics ${world.hydrographics}/10 · Surface water ${environment.surface_water_allowed?'allowed':'not allowed'} · Ordinary vegetation ${environment.ordinary_vegetation_allowed?'allowed':'not allowed'}`;
    document.getElementById('world-status').textContent=environment.solid_surface?'SPHERICAL CORE WORLD GENERATED':'CORE WORLD RESOLVED · NO SOLID SURFACE';
    const climateBaseline=climate?.parameters?.mean_surface_temperature_c;
    const waterPercent=(metrics.waterVertexFraction*100).toFixed(1);
    document.getElementById('terrain-readout').textContent=environment.solid_surface
      ? `Spherical terrain · detail ${metrics.detailLevel}/8 · ${metrics.segments} segments · ${metrics.triangles.toLocaleString()} triangles · ${waterPercent}% sampled ocean · ${metrics.landVertices.toLocaleString()} land vertices`
      : 'This body has no solid terrain surface in CORE environmental rules.';
    document.getElementById('scale-readout').textContent=
      `REFERENCE BEACON · ${metrics.referenceMarkerHeight.toFixed(1)} RENDER UNITS TALL · PLANET RADIUS ${metrics.renderRadius} UNITS`;
    document.getElementById('world-stats').textContent=`World ${world.id} · Radius ${metrics.planetRadiusKm.toLocaleString()} km · Terrain seed ${seedText.slice(0,16)}… · ${metrics.vertices.toLocaleString()} vertices · Climate baseline ${Number.isFinite(climateBaseline)?climateBaseline+' °C':'pending'} · ${Number(world.moons?.length??0)} moons`;
  }
  bindControls(){
    const bind=(id,event,fn)=>document.getElementById(id).addEventListener(event,fn);
    bind('generate-world','click',()=>window.CORE_ENVIRONMENT?.resolveWorld?.());
    for(const [id,out,format] of [['detail','detail-value',v=>v+' / 8'],['time-of-day','time-value',v=>String(v).padStart(2,'0')+':00'],['fog-distance','fog-value',v=>v],['wind-strength','wind-value',v=>v+'%']]){
      bind(id,'input',e=>{document.getElementById(out).textContent=format(e.target.value);if(id==='time-of-day')this.applyTimeOfDay();if(id==='fog-distance')this.applyFog();if(id==='wind-strength')this.weather.set(this.value('weather-type'),Number(this.value('wind-strength'))/100*24);});
    }
    bind('detail','change',()=>this.generate());
    bind('reset-view','click',()=>{this.yaw=.63;this.pitch=.48;this.distance=185;});
    bind('wireframe-enabled','change',e=>this.terrain.setWireframe(e.target.checked));
    bind('fog-enabled','change',()=>this.applyFog());bind('weather-type','change',()=>this.weather.set(this.value('weather-type'),Number(this.value('wind-strength'))/100*24));
    const canvas=this.renderer.domElement;
    canvas.addEventListener('pointerdown',e=>{this.drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{
      if(this.drag){this.yaw-=(e.clientX-this.drag.x)*.006;this.pitch=THREE.MathUtils.clamp(this.pitch+(e.clientY-this.drag.y)*.005,.12,1.25);this.drag={x:e.clientX,y:e.clientY};}
      this.inspectPointer(e);
    });
    canvas.addEventListener('pointerup',()=>this.drag=null);canvas.addEventListener('pointercancel',()=>this.drag=null);
    canvas.addEventListener('wheel',e=>{this.distance=THREE.MathUtils.clamp(this.distance+e.deltaY*.18,65,390);e.preventDefault();},{passive:false});
  }
  inspectPointer(event){
    const rect=this.renderer.domElement.getBoundingClientRect();this.pointer.set(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
    this.raycaster.setFromCamera(this.pointer,this.camera);
    const hit=this.terrain.mesh?this.raycaster.intersectObject(this.terrain.mesh,true)[0]:null;
    if(hit){
      const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const radial=hit.point.clone().normalize();
      const slope=Math.acos(THREE.MathUtils.clamp(normal.dot(radial),-1,1))*THREE.MathUtils.RAD2DEG;
      const latitude=Math.asin(THREE.MathUtils.clamp(radial.y,-1,1))*THREE.MathUtils.RAD2DEG;
      const longitude=Math.atan2(radial.z,radial.x)*THREE.MathUtils.RAD2DEG;
      document.getElementById('pointer-readout').textContent=`Lat ${latitude.toFixed(2)}° · Lon ${longitude.toFixed(2)}° · radius ${hit.point.length().toFixed(2)} · slope ${slope.toFixed(1)}°`;
    }
  }
  applyTimeOfDay(){
    const hour=Number(this.value('time-of-day'));const angle=((hour-6)/24)*Math.PI*2;
    const daylight=Math.max(0,Math.sin(angle));const twilight=Math.max(0,1-Math.abs(hour-6)/3,1-Math.abs(hour-18)/3);
    this.sun.position.set(Math.cos(angle)*100,Math.max(5,daylight*125),Math.sin(angle)*70);
    this.sun.intensity=.12+daylight*2.5;this.ambient.intensity=.35+daylight*1.15;
    const sky=new THREE.Color().setHSL(.57,.28,.055+daylight*.42+twilight*.035);
    this.scene.background=sky;if(this.scene.fog)this.scene.fog.color.copy(sky);
    this.sun.color.setHSL(.1,.48,.68+daylight*.28);
  }
  applyFog(){if(!document.getElementById('fog-enabled').checked){this.scene.fog=null;return;}const distance=Number(this.value('fog-distance'));this.scene.fog=new THREE.Fog(this.scene.background,distance*.35,distance);}
  resize(){if(this.disposed)return;const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);}
  animate(){
    if(this.disposed)return;requestAnimationFrame(()=>this.animate());const delta=Math.min(this.clock.getDelta(),.05);
    this.camera.position.set(this.target.x+Math.sin(this.yaw)*Math.cos(this.pitch)*this.distance,this.target.y+Math.sin(this.pitch)*this.distance,this.target.z+Math.cos(this.yaw)*Math.cos(this.pitch)*this.distance);
    this.camera.lookAt(this.target);this.weather.update(delta);this.renderer.render(this.scene,this.camera);
  }
  dispose(){this.disposed=true;this.resizeObserver?.disconnect();this.terrain.dispose();this.weather.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}
