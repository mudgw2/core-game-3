export class PlayerAnimationController {
 constructor(mixer,clips,diagnostics,loopOnce,loopRepeat){
  this.mixer=mixer;this.diagnostics=diagnostics;this.loopOnce=loopOnce;this.loopRepeat=loopRepeat;
  this.clips=new Map(clips.map(clip=>[clip.name,clip]));
  this.clipNames={
   idle:'Idle_A',walk:'Walk',walk_backward:'Walk_Backwards',run:'Sprint',
   jump_start:'Jump_Start',jump_air:'Jump_air',jump_land:'Jump_Land',
   crouch_idle:'Crouch_Idle',crouch_walk:'Crouch_Walk',crawl:'Crawl'
  };
  this.currentState=null;this.currentAction=null;this.pendingState=null;
  this.finished=e=>this.onFinished(e);
  this.mixer.addEventListener('finished',this.finished);
  this.setState('idle');
 }
 setState(state){
  if(!this.clipNames[state])state='idle';
  if(state===this.currentState)return;
  if(this.currentState==='jump_start'&&state!=='jump_land'){
   this.pendingState=state;return;
  }
  if(this.currentState==='jump_land'&&state!=='jump_land'){
   this.pendingState=state;return;
  }
  this.play(state);
 }
 play(state){
  const clipName=this.clipNames[state],clip=this.clips.get(clipName);
  if(!clip){
   this.diagnostics?.record('player_animation_clip_missing',{state,clip:clipName});
   if(state!=='idle'&&this.clips.has(this.clipNames.idle))return this.play('idle');
   return;
  }
  const previous=this.currentAction,action=this.mixer.clipAction(clip);
  const oneShot=state==='jump_start'||state==='jump_land';
  action.reset();action.enabled=true;action.setEffectiveTimeScale(1);action.setEffectiveWeight(1);
  action.setLoop(oneShot?this.loopOnce:this.loopRepeat,oneShot?1:Infinity);
  action.clampWhenFinished=oneShot;action.fadeIn(.16);action.play();
  if(previous&&previous!==action)previous.fadeOut(.16);
  this.currentState=state;this.currentAction=action;
  if(state==='jump_start')this.pendingState='jump_air';
  if(state==='jump_land')this.pendingState='idle';
  this.diagnostics?.record('player_animation_changed',{state,clip:clipName});
 }
 onFinished(event){
  if(event.action!==this.currentAction)return;
  if(this.currentState!=='jump_start'&&this.currentState!=='jump_land')return;
  const next=this.pendingState|| (this.currentState==='jump_start'?'jump_air':'idle');
  this.pendingState=null;this.play(next);
 }
 update(delta){this.mixer.update(delta);}
 dispose(){
  this.mixer.removeEventListener('finished',this.finished);
  this.mixer.stopAllAction();this.currentAction=null;this.pendingState=null;
 }
}
