import * as THREE from 'three';
export class FollowCamera {
 constructor(camera,canvas){
  this.camera=camera;this.canvas=canvas;this.yaw=0;this.pitch=.34;this.distance=11;this.target=new THREE.Vector3();this.dragging=false;this.last={x:0,y:0};
  this.down=e=>{this.dragging=true;this.last={x:e.clientX,y:e.clientY};canvas.setPointerCapture?.(e.pointerId);};
  this.move=e=>{if(!this.dragging)return;this.yaw-=(e.clientX-this.last.x)*.006;
   this.pitch=THREE.MathUtils.clamp(this.pitch+(e.clientY-this.last.y)*.003,.12,.85);this.last={x:e.clientX,y:e.clientY};};
  this.up=()=>{this.dragging=false;};this.wheel=e=>{this.distance=THREE.MathUtils.clamp(this.distance+Math.sign(e.deltaY)*1.2,4.5,26);};
  this.contextMenu=e=>e.preventDefault();
  canvas.addEventListener('pointerdown',this.down);canvas.addEventListener('pointermove',this.move);
  canvas.addEventListener('pointerup',this.up);canvas.addEventListener('pointercancel',this.up);
  canvas.addEventListener('wheel',this.wheel,{passive:true});
  canvas.addEventListener('contextmenu',this.contextMenu);
 }
 update(delta,pos,targetOffsetX=0){
  this.target.set(pos.x+targetOffsetX,pos.y+1.15,pos.z);const horizontal=Math.cos(this.pitch)*this.distance;
  const desired=new THREE.Vector3(this.target.x+Math.sin(this.yaw)*horizontal,
   this.target.y+Math.sin(this.pitch)*this.distance,this.target.z+Math.cos(this.yaw)*horizontal);
  this.camera.position.lerp(desired,1-Math.exp(-8*delta));this.camera.lookAt(this.target);
 }
 dispose(){
  this.canvas.removeEventListener('pointerdown',this.down);this.canvas.removeEventListener('pointermove',this.move);
  this.canvas.removeEventListener('pointerup',this.up);this.canvas.removeEventListener('pointercancel',this.up);
  this.canvas.removeEventListener('wheel',this.wheel);
  this.canvas.removeEventListener('contextmenu',this.contextMenu);
 }
}
