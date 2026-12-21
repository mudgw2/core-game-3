import * as THREE from 'three';
export class PlayerController {
 constructor(player,world,camera){
  this.player=player;this.world=world;this.camera=camera;this.keys=new Set();this.speed=8;this.boundary=world.size/2-2;
  this.down=e=>{const k=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();this.keys.add(k);}};
  this.up=e=>this.keys.delete(e.key.toLowerCase());this.blur=()=>this.keys.clear();
  addEventListener('keydown',this.down);addEventListener('keyup',this.up);addEventListener('blur',this.blur);
 }
 update(delta){
  const f=Number(this.keys.has('w')||this.keys.has('arrowup'))-Number(this.keys.has('s')||this.keys.has('arrowdown'));
  const r=Number(this.keys.has('d')||this.keys.has('arrowright'))-Number(this.keys.has('a')||this.keys.has('arrowleft'));
  if(!f&&!r)return;const input=new THREE.Vector2(r,f).normalize(),yaw=this.camera.yaw;
  const fx=-Math.sin(yaw),fz=-Math.cos(yaw),rx=Math.cos(yaw),rz=-Math.sin(yaw);
  const x=THREE.MathUtils.clamp(this.player.position.x+(rx*input.x+fx*input.y)*this.speed*delta,-this.boundary,this.boundary);
  const z=THREE.MathUtils.clamp(this.player.position.z+(rz*input.x+fz*input.y)*this.speed*delta,-this.boundary,this.boundary);
  this.player.position.set(x,this.world.getHeightAt(x,z),z);
 }
 dispose(){removeEventListener('keydown',this.down);removeEventListener('keyup',this.up);removeEventListener('blur',this.blur);this.keys.clear();}
}
