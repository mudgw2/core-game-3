
export class PlayerController {
 constructor(player,world,camera){
  this.player=player;this.world=world;this.camera=camera;this.keys=new Set();
  this.boundary=world.size/2-2;this.verticalOffset=0;this.verticalVelocity=0;this.grounded=true;
  this.walkSpeed=8;this.runSpeed=14;this.crouchSpeed=3.2;this.crawlSpeed=1.7;
  this.jumpImpulse=9.2;this.gravity=24;this.jumpRequested=false;
  this.down=e=>{
   const code=e.code;
   if(!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
    'ShiftLeft','ShiftRight','Space','KeyC','KeyX'].includes(code))return;
   if(e.target instanceof HTMLElement&&
    (e.target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)))return;
   e.preventDefault();
   if(code==='Space'&&!this.keys.has(code))this.jumpRequested=true;
   this.keys.add(code);
  };
  this.up=e=>this.keys.delete(e.code);
  this.blur=()=>{this.keys.clear();this.jumpRequested=false;};
  addEventListener('keydown',this.down);addEventListener('keyup',this.up);addEventListener('blur',this.blur);
 }
 update(delta){
  const forward=Number(this.keys.has('KeyW')||this.keys.has('ArrowUp'))-
   Number(this.keys.has('KeyS')||this.keys.has('ArrowDown'));
  const right=Number(this.keys.has('KeyD')||this.keys.has('ArrowRight'))-
   Number(this.keys.has('KeyA')||this.keys.has('ArrowLeft'));
  const inputLength=Math.hypot(right,forward),moving=inputLength>0;
  const inputX=moving?right/inputLength:0,inputY=moving?forward/inputLength:0;

  const crawling=this.keys.has('KeyX'),crouching=!crawling&&this.keys.has('KeyC');
  const running=!crawling&&!crouching&&forward>=0&&(this.keys.has('ShiftLeft')||this.keys.has('ShiftRight'));
  let x=this.player.position.x,z=this.player.position.z;
  if(moving){
   const yaw=this.camera.yaw,fx=-Math.sin(yaw),fz=-Math.cos(yaw),rx=Math.cos(yaw),rz=-Math.sin(yaw);
   const speed=crawling?this.crawlSpeed:crouching?this.crouchSpeed:running?this.runSpeed:this.walkSpeed;
   x=Math.max(-this.boundary,Math.min(this.boundary,x+(rx*inputX+fx*inputY)*speed*delta));
   z=Math.max(-this.boundary,Math.min(this.boundary,z+(rz*inputX+fz*inputY)*speed*delta));
  }

  let jumped=false,landed=false;
  if(this.jumpRequested&&this.grounded&&!crawling&&!crouching){
   this.verticalVelocity=this.jumpImpulse;this.grounded=false;jumped=true;
  }
  this.jumpRequested=false;

  if(!this.grounded){
   this.verticalOffset+=this.verticalVelocity*delta;
   this.verticalVelocity-=this.gravity*delta;
  }
  const groundHeight=this.world.getHeightAt(x,z);
  if(!this.grounded&&this.verticalOffset<=0){
   this.verticalOffset=0;this.verticalVelocity=0;this.grounded=true;landed=true;
  }
  this.player.position.set(x,groundHeight+this.verticalOffset,z);

  if(jumped)return 'jump_start';
  if(!this.grounded)return 'jump_air';
  if(landed)return 'jump_land';
  if(crawling)return moving?'crawl':'crouch_idle';
  if(crouching)return moving?'crouch_walk':'crouch_idle';
  if(!moving)return 'idle';
  if(running)return 'run';
  if(forward<0&&right===0)return 'walk_backward';
  return 'walk';
 }
 dispose(){
  removeEventListener('keydown',this.down);removeEventListener('keyup',this.up);
  removeEventListener('blur',this.blur);this.keys.clear();
 }
}
