import * as THREE from 'three';
import {World} from '../world/World.js';
import {AvatarLoader} from '../assets/AvatarLoader.js';
import {PlayerController} from '../player/PlayerController.js';
import {PlayerAnimationController} from '../player/PlayerAnimationController.js';
import {FollowCamera} from '../camera/FollowCamera.js';

export class GameRuntime {
 constructor(options){Object.assign(this,options);this.renderer=this.scene=this.camera=this.world=this.player=null;
  this.controller=this.followCamera=this.resizeObserver=this.mixer=this.animationController=null;this.frameId=0;this.running=false;this.disposed=false;this.contextLost=false;}
 async start(){
  const started=performance.now();
  try{
   this.status.textContent='Checking browser graphics capabilities…';this.diagnostics.record('runtime_starting',{three_version:THREE.REVISION});
   const probe=document.createElement('canvas'),gl=probe.getContext('webgl2')||probe.getContext('webgl');
   if(!gl)throw new Error('This browser does not provide a supported WebGL context.');
   this.diagnostics.record('webgl_capability_checked',{webgl2:typeof WebGL2RenderingContext!=='undefined'&&gl instanceof WebGL2RenderingContext,
    max_texture_size:gl.getParameter(gl.MAX_TEXTURE_SIZE)});
   this.initializeRenderer();this.initializeScene();this.world=new World();this.scene.add(this.world.group);this.diagnostics.record('world_initialized');
   this.status.textContent='Loading player model…';
   const avatar=await AvatarLoader.load(this.config.avatarAsset,this.diagnostics);
   this.player=new THREE.Group();this.player.add(avatar);this.player.position.set(0,this.world.getHeightAt(0,0),0);this.scene.add(this.player);
   const clips=avatar.userData.animationClips||[];
   // Prefer an explicitly upright idle. Broad "idle" matching previously selected
   // Crouch_Idle because it appears earlier in this GLB's animation list.
   const idleNames=['Idle_A','Idle_Subtle','Idle_Listening','Idle_Talking','Idle_FoldArms'];
   const idleClip=idleNames.map(name=>clips.find(clip=>clip.name===name)).find(Boolean)
    ||clips.find(clip=>/^(idle|stand|neutral)(_|$)/i.test(clip.name)&&!/crouch|sit|sleep|zombie/i.test(clip.name));
   this.mixer=new THREE.AnimationMixer(avatar);
   this.animationController=new PlayerAnimationController(this.mixer,clips,this.diagnostics,THREE.LoopOnce,THREE.LoopRepeat);
   if(idleClip)this.diagnostics.record('avatar_idle_animation_started',{clip:idleClip.name,duration_seconds:idleClip.duration});
   else this.diagnostics.record('avatar_idle_animation_unavailable',{available_clips:clips.map(clip=>clip.name)});
   this.followCamera=new FollowCamera(this.camera,this.renderer.domElement);
   this.controller=new PlayerController(this.player,this.world,this.followCamera);
   this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(this.viewport);this.resize();
   this.loadingPanel.hidden=true;this.running=true;this.lastFrame=performance.now();this.frameId=requestAnimationFrame(t=>this.frame(t));
   this.diagnostics.record('runtime_ready',{three_version:THREE.REVISION,duration_ms:performance.now()-started});
  }catch(error){this.diagnostics.record('runtime_initialization_failed',{message:String(error.message||error).slice(0,240),
    duration_ms:performance.now()-started});this.dispose();throw error;}
 }
 initializeRenderer(){
  this.renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));this.renderer.setSize(this.viewport.clientWidth,this.viewport.clientHeight);
  this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFShadowMap;
  this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.viewport.prepend(this.renderer.domElement);
  this.diagnostics.record('renderer_initialized',{three_version:THREE.REVISION,webgl2:this.renderer.capabilities.isWebGL2,
   max_texture_size:this.renderer.capabilities.maxTextureSize,max_anisotropy:this.renderer.capabilities.getMaxAnisotropy()});
  this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.contextLost=true;this.running=false;
   this.diagnostics.record('webgl_context_lost');this.showFailure(new Error('Graphics context lost. Reload to restart.'));});
  this.renderer.domElement.addEventListener('webglcontextrestored',()=>this.diagnostics.record('webgl_context_restored'));
 }
 initializeScene(){
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0x9baeb0);this.scene.fog=new THREE.Fog(0x9baeb0,180,620);
  this.camera=new THREE.PerspectiveCamera(60,this.viewport.clientWidth/Math.max(1,this.viewport.clientHeight),.1,1600);
  this.scene.add(new THREE.HemisphereLight(0xcbd9d8,0x414744,1.7));
  const sun=new THREE.DirectionalLight(0xffe7c5,2.2);sun.position.set(-120,180,90);sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-100,right:100,top:100,bottom:-100});this.scene.add(sun);
 }
 frame(time){
  if(!this.running||this.disposed||this.contextLost)return;
  const delta=Math.min((time-this.lastFrame)/1000,.05);this.lastFrame=time;
  const animationState=this.controller.update(delta);this.animationController?.setState(animationState);this.animationController?.update(delta);
  this.followCamera.update(delta,this.player.position);this.renderer.render(this.scene,this.camera);
  this.frameId=requestAnimationFrame(t=>this.frame(t));
 }
 resize(){
  if(!this.renderer||!this.camera||this.disposed)return;const w=Math.max(1,this.viewport.clientWidth),h=Math.max(1,this.viewport.clientHeight);
  this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
  this.diagnostics.record('viewport_resized',{viewport_width:w,viewport_height:h});
 }
 showFailure(error){
  this.loadingPanel.hidden=true;this.errorPanel.hidden=false;const h=document.createElement('h2'),p=document.createElement('p');
  h.textContent='Environment initialization failed';p.textContent=String(error.message||error);this.errorPanel.replaceChildren(h,p);
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.running=false;if(this.frameId)cancelAnimationFrame(this.frameId);
  this.resizeObserver?.disconnect();if(this.animationController)this.animationController.dispose();else this.mixer?.stopAllAction();this.controller?.dispose();this.followCamera?.dispose();this.world?.dispose();
  this.player?.traverse(o=>{o.geometry?.dispose();if(o.material){const ms=Array.isArray(o.material)?o.material:[o.material];
   ms.forEach(m=>{Object.values(m).forEach(v=>{if(v?.isTexture)v.dispose();});m.dispose();});}});
  this.renderer?.dispose();this.renderer?.domElement.remove();this.diagnostics.record('runtime_disposed',{context_lost:this.contextLost});
 }
}
