export class PlayerAnimationController {
 constructor(mixer,clips,diagnostics,loopOnce,loopRepeat){
  this.mixer=mixer;this.diagnostics=diagnostics;this.loopOnce=loopOnce;this.loopRepeat=loopRepeat;
  this.clips=new Map(clips.map(clip=>[clip.name,clip]));
  const normalizedNames=new Map([...this.clips.keys()].map(name=>[
   String(name).toLowerCase().replace(/[^a-z0-9]/g,''),name
  ]));
  const choose=(names)=>{
   const exact=names.find(name=>this.clips.has(name));
   if(exact)return exact;
   for(const name of names){
    const match=normalizedNames.get(String(name).toLowerCase().replace(/[^a-z0-9]/g,''));
    if(match)return match;
   }
   return names[0];
  };
  this.clipNames={
   idle:choose(['Idle_A','Idle_Subtle','Idle','Neutral_Idle','Idle_Loop']),
   walk:choose(['Walk','Walk_Fwd','Walking','Walk_Loop','Walk_Formal_Loop']),
   walk_backward:choose(['Walk_Backwards','Walk_Backward','Walk','Walk_Loop']),
   run:choose(['Sprint','Run','Running','Sprint_Loop']),
   jump_start:choose(['Jump_Start','JumpStart','Jump']),
   jump_air:choose(['Jump_air','Jump_Air','Jump_Loop']),
   jump_land:choose(['Jump_Land','JumpLand','Idle_A','Idle_Loop']),
   crouch_idle:choose(['Crouch_Idle','CrouchIdle','Idle_A','Crouch_Idle_Loop']),
   crouch_walk:choose(['Crouch_Walk','CrouchWalk','Walk','Crouch_Fwd_Loop']),
   crawl:choose(['Crawl','Crawl_RM','Crouch_Walk','Crouch_Fwd_Loop'])
  };
  this.currentState=null;this.currentAction=null;this.pendingState=null;
  this.finished=e=>this.onFinished(e);
  this.mixer.addEventListener('finished',this.finished);
  this.setState('idle');
 }
 setState(state){
  if(!this.clipNames[state])state='idle';
  if(state===this.currentState)return;
  if(this.currentState==='jump_start'&&state!=='jump_land'){this.pendingState=state;return;}
  if(this.currentState==='jump_land'&&state!=='jump_land'){this.pendingState=state;return;}
  this.play(state);
 }
 play(state){
  const clipName=this.clipNames[state],clip=this.clips.get(clipName);
  if(!clip){
   this.diagnostics?.record('player_animation_clip_missing',{state,clip:clipName});
   if(state!=='idle'&&this.clips.has(this.clipNames.idle))return this.play('idle');
   this.currentState=state;this.currentAction=null;return;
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
  const next=this.pendingState||(this.currentState==='jump_start'?'jump_air':'idle');
  this.pendingState=null;this.play(next);
 }
 update(delta){this.mixer.update(delta);}
 dispose(){
  this.mixer.removeEventListener('finished',this.finished);
  this.mixer.stopAllAction();this.currentAction=null;this.pendingState=null;
 }
}
