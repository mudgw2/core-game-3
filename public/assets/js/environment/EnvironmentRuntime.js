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
    this.host=document.getElementById('environment-canvas');this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(52,1,.1,100000000);
    this.renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1;
    this.host.append(this.renderer.domElement);
    this.terrain=new SphericalTerrainGenerator(this.scene);this.weather=new WeatherSystem(this.scene);
    this.ambient=new THREE.HemisphereLight(0xc9d9e4,0x465044,1.35);this.scene.add(this.ambient);
    this.sun=new THREE.DirectionalLight(0xffe2b8,2.4);this.sun.position.set(-75,110,65);this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.camera.left=-140;this.sun.shadow.camera.right=140;this.sun.shadow.camera.top=140;this.sun.shadow.camera.bottom=-140;this.scene.add(this.sun);
    this.target=new THREE.Vector3(0,0,0);this.distance=285;this.yaw=.42;this.pitch=.92;
    this.camera.position.set(0,0,this.distance);this.camera.lookAt(this.target);
    this.raycaster=new THREE.Raycaster();this.pointer=new THREE.Vector2();this.timer=new THREE.Timer();this.drag=null;this.disposed=false;this.surfaceMode=false;this.surfacePosition=new THREE.Vector3();this.surfaceUp=new THREE.Vector3(0,1,0);this.keys=new Set();this.surfaceYaw=0;this.surfacePitch=0;
    this.bindControls();this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(this.host);
    this.generate();this.focusBeacon();this.applyTimeOfDay();this.applyFog();this.weather.set('clear',0);this.resize();this.applyFog();this.animate();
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
    const radiusKm=metrics.planetRadiusKm;
    const radiusLabel=radiusKm>=1000?(radiusKm/1000).toLocaleString(undefined,{maximumFractionDigits:2})+' million km':radiusKm.toLocaleString(undefined,{maximumFractionDigits:1})+' km';
    document.getElementById('scale-readout').textContent=
      `REAL SCALE · 1 UNIT = 1 METRE · BEACON ${metrics.referenceMarkerHeight.toFixed(1)} m · PLANET RADIUS ${radiusLabel}`;
    document.getElementById('world-stats').textContent=`World ${world.id} · Radius ${metrics.planetRadiusKm.toLocaleString()} km · Terrain seed ${seedText.slice(0,16)}… · ${metrics.vertices.toLocaleString()} vertices · Climate baseline ${Number.isFinite(climateBaseline)?climateBaseline+' °C':'pending'} · ${Number(world.moons?.length??0)} moons`;
  }
  bindControls(){
    const bind=(id,event,fn)=>document.getElementById(id).addEventListener(event,fn);
    bind('generate-world','click',()=>window.CORE_ENVIRONMENT?.resolveWorld?.());
    for(const [id,out,format] of [['detail','detail-value',v=>v+' / 8'],['time-of-day','time-value',v=>String(v).padStart(2,'0')+':00'],['fog-distance','fog-value',v=>v],['wind-strength','wind-value',v=>v+'%']]){
      bind(id,'input',e=>{document.getElementById(out).textContent=format(e.target.value);if(id==='time-of-day')this.applyTimeOfDay();if(id==='fog-distance')this.applyFog();if(id==='wind-strength')this.weather.set(this.value('weather-type'),Number(this.value('wind-strength'))/100*24);});
    }
    bind('detail','change',()=>this.generate());
    bind('reset-view','click',()=>{this.setSurfaceMode(false);this.focusBeacon();});
    bind('zoom-distance','input',e=>this.setZoom(Number(e.target.value)));
    bind('zoom-in','click',()=>this.setZoom(this.distance*.82));
    bind('zoom-out','click',()=>this.setZoom(this.distance*1.22));
    bind('surface-mode','click',()=>this.setSurfaceMode(!this.surfaceMode));
    bind('wireframe-enabled','change',e=>this.terrain.setWireframe(e.target.checked));
    bind('fog-enabled','change',()=>this.applyFog());bind('weather-type','change',()=>this.weather.set(this.value('weather-type'),Number(this.value('wind-strength'))/100*24));
    const canvas=this.renderer.domElement;
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('pointerdown',e=>{this.drag={x:e.clientX,y:e.clientY,button:e.button};canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{
      if(this.drag){const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;if(this.surfaceMode){this.surfaceYaw-=dx*.004;this.surfacePitch=THREE.MathUtils.clamp(this.surfacePitch-dy*.004,-1.35,1.35);}else if(this.drag.button===2){const right=new THREE.Vector3().crossVectors(this.camera.getWorldDirection(new THREE.Vector3()),this.camera.up).normalize();this.target.addScaledVector(right,-dx*this.distance*.0018);this.target.addScaledVector(this.camera.up,dy*this.distance*.0018);}else{this.yaw-=dx*.006;this.pitch=THREE.MathUtils.clamp(this.pitch+dy*.005,.12,1.25);}this.drag={...this.drag,x:e.clientX,y:e.clientY};}
      this.inspectPointer(e);
    });
    canvas.addEventListener('pointerup',()=>this.drag=null);canvas.addEventListener('pointercancel',()=>this.drag=null);
    canvas.addEventListener('wheel',e=>{if(!this.surfaceMode)this.setZoom(this.distance*Math.exp(e.deltaY*.0012));e.preventDefault();},{passive:false});
    window.addEventListener('keydown',e=>{if(['KeyW','KeyA','KeyS','KeyD','Space'].includes(e.code)){this.keys.add(e.code);if(this.surfaceMode)e.preventDefault();}});
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
  }
  focusBeacon(){
    this.setSurfaceMode(false);
    const beacon=this.terrain.referenceGroup;
    if(!beacon){
      // A beacon is generated only when a land location exists. Do not
      // silently fall back to an unrelated planet-centred camera pose.
      document.getElementById('world-status').textContent='NO BEACON AVAILABLE · NO LAND LOCATION';
      return;
    }

    // Aim at the beacon's actual world-space light position, not the
    // planet origin or a guessed beacon coordinate.
    beacon.updateMatrixWorld(true);
    const beaconAim=beacon.localToWorld(new THREE.Vector3(0,4.55,0));
    const radial=beaconAim.clone().normalize();
    const reference=Math.abs(radial.y)>.96
      ? new THREE.Vector3(0,0,1)
      : new THREE.Vector3(0,1,0);
    const tangent=new THREE.Vector3().crossVectors(reference,radial).normalize();

    // Start a short distance away, tangent to the surface, at the beacon's
    // radial height. The beacon is therefore directly in front of the camera.
    const cameraPosition=beaconAim.clone().addScaledVector(tangent,12);
    const direction=cameraPosition.clone().sub(beaconAim).normalize();
    this.target.copy(beaconAim);
    this.distance=cameraPosition.distanceTo(beaconAim);
    this.yaw=Math.atan2(direction.x,direction.z);
    this.pitch=Math.asin(THREE.MathUtils.clamp(direction.y,-1,1));
    this.camera.up.copy(radial);
    this.camera.position.copy(cameraPosition);
    this.camera.lookAt(beaconAim);
    this.setZoom(this.distance);
    this.camera.updateMatrixWorld(true);
  }
  setZoom(distance){
    const radius=this.terrain.metrics?.renderRadius??100;
    this.distance=THREE.MathUtils.clamp(Number(distance)||26,8,Math.max(900,radius*4));
    const slider=document.getElementById('zoom-distance');
    if(slider){slider.max=String(Math.max(900,radius*4));slider.value=String(Math.round(this.distance));}
    const output=document.getElementById('zoom-value');
    if(output)output.textContent=`${Math.round(this.distance).toLocaleString()} m`;
    if(this.scene.fog&&document.getElementById('fog-enabled').checked)this.applyFog();
  }
  setSurfaceMode(enabled){
    if(enabled){
      const beacon=this.terrain.referenceGroup;
      if(!beacon){document.getElementById('world-status').textContent='NO LAND SPAWN AVAILABLE';return;}
      this.surfaceMode=true;this.surfacePosition.copy(beacon.position).normalize().multiplyScalar(beacon.position.length()+3.2);
      this.surfaceUp.copy(this.surfacePosition).normalize();this.surfaceYaw=0;this.surfacePitch=0;this.keys.clear();
      document.getElementById('surface-mode').textContent='Return to orbit';
      document.getElementById('world-status').textContent='SURFACE EXPLORATION · WASD MOVE · DRAG LOOK';
    }else{
      this.surfaceMode=false;this.keys.clear();document.getElementById('surface-mode').textContent='Enter surface mode';
      document.getElementById('world-status').textContent='ORBITAL EXPLORATION';
    }
  }
  updateSurface(delta){
    const up=this.surfaceUp.copy(this.surfacePosition).normalize();
    const reference=Math.abs(up.y)>.96?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0);
    const east=new THREE.Vector3().crossVectors(reference,up).normalize();
    const north=new THREE.Vector3().crossVectors(up,east).normalize();
    const forward=north.clone().multiplyScalar(Math.cos(this.surfaceYaw)).addScaledVector(east,Math.sin(this.surfaceYaw));
    const right=new THREE.Vector3().crossVectors(forward,up).normalize();
    const movement=new THREE.Vector3();
    if(this.keys.has('KeyW'))movement.add(forward);if(this.keys.has('KeyS'))movement.sub(forward);
    if(this.keys.has('KeyD'))movement.add(right);if(this.keys.has('KeyA'))movement.sub(right);
    if(movement.lengthSq()>0){movement.normalize().multiplyScalar(10*delta);this.surfacePosition.add(movement);}
    const radial=this.surfacePosition.clone().normalize();
    this.raycaster.set(new THREE.Vector3(),radial);this.raycaster.far=(this.terrain.metrics?.renderRadius??100)*2;
    const terrainSurface=this.terrain.mesh?.getObjectByName('CORE_Spherical_Terrain');
    const hit=terrainSurface?this.raycaster.intersectObject(terrainSurface,false)[0]:null;
    const groundRadius=hit?hit.point.length():100;
    this.surfacePosition.copy(radial.multiplyScalar(groundRadius+2.4));this.surfaceUp.copy(radial);
    const lookForward=forward.clone().applyAxisAngle(right,this.surfacePitch).normalize();
    this.camera.position.copy(this.surfacePosition);
    this.camera.up.copy(this.surfaceUp);
    this.camera.lookAt(this.surfacePosition.clone().add(lookForward));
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
  applyFog(){if(!document.getElementById('fog-enabled').checked){this.scene.fog=null;return;}const distance=Math.max(Number(this.value('fog-distance')),this.distance+180);this.scene.fog=new THREE.Fog(this.scene.background,distance*.72,distance*1.65);}
  resize(){if(this.disposed)return;const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);}
  animate(){
    if(this.disposed)return;requestAnimationFrame(()=>this.animate());this.timer.update();const delta=Math.min(this.timer.getDelta(),.05);
    if(this.surfaceMode){this.updateSurface(delta);}else{
      const direction=new THREE.Vector3(Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch),Math.cos(this.yaw)*Math.cos(this.pitch)).normalize();
      const desired=this.target.clone().addScaledVector(direction,this.distance);
      // Orbit mode is an overview camera: do not clamp it to the near-side terrain.
      // The previous collision ray placed the camera just above the planet surface,
      // leaving the user looking across the horizon instead of seeing the world.
      this.camera.position.copy(desired);
      this.camera.up.set(0,1,0);this.camera.lookAt(this.target);
    }this.weather.update(delta);this.renderer.render(this.scene,this.camera);
    const cameraReadout=document.getElementById('camera-readout');
    if(cameraReadout){
      const forward=this.camera.getWorldDirection(new THREE.Vector3());
      const altitude=Math.max(0,this.camera.position.length()-(this.terrain.metrics?.renderRadius??100));
      const mesh=this.terrain.mesh;
      const terrain=mesh?mesh.getObjectByName('CORE_Spherical_Terrain'):null;
      const ocean=mesh?mesh.getObjectByName('CORE_Planetary_Ocean'):null;
      cameraReadout.textContent=`CAM ${this.camera.position.x.toFixed(0)},${this.camera.position.y.toFixed(0)},${this.camera.position.z.toFixed(0)} · LOOK ${forward.x.toFixed(2)},${forward.y.toFixed(2)},${forward.z.toFixed(2)} · WORLD ${mesh?.visible?'ON':'OFF'} · LAND ${terrain?.visible?'ON':'OFF'} · OCEAN ${ocean?.visible?'ON':'OFF'} · DRAW ${this.renderer.info.render.calls}`;
    }
  }
  dispose(){this.disposed=true;this.resizeObserver?.disconnect();this.terrain.dispose();this.weather.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}
