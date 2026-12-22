import test from 'node:test';
import assert from 'node:assert/strict';
import {PlayerAnimationController} from '../../public/assets/js/player/PlayerAnimationController.js';

class FakeAction {
 constructor(clip){this.clip=clip;this.playCount=0;this.fadeOutCount=0;}
 reset(){return this;}
 setEffectiveTimeScale(){return this;}
 setEffectiveWeight(){return this;}
 setLoop(mode,repetitions){this.loop={mode,repetitions};return this;}
 fadeIn(){return this;}
 fadeOut(){this.fadeOutCount++;return this;}
 play(){this.playCount++;return this;}
}
class FakeMixer {
 constructor(){this.actions=new Map();this.listeners=new Map();this.currentAction=null;}
 clipAction(clip){
  if(!this.actions.has(clip.name))this.actions.set(clip.name,new FakeAction(clip));
  this.currentAction=this.actions.get(clip.name);return this.currentAction;
 }
 addEventListener(name,handler){this.listeners.set(name,handler);}
 removeEventListener(name){this.listeners.delete(name);}
 stopAllAction(){}
 update(){}
 finishCurrent(){this.listeners.get('finished')?.({action:this.currentAction});}
}
const clips=['Idle_A','Walk','Walk_Backwards','Sprint','Jump_Start','Jump_air','Jump_Land',
 'Crouch_Idle','Crouch_Walk','Crawl'].map(name=>({name,duration:1}));

function setup(){
 const mixer=new FakeMixer();
 const controller=new PlayerAnimationController(mixer,clips,{record(){}},2200,2201);
 return {mixer,controller};
}

test('starts in standing idle and changes to walking and running clips',()=>{
 const {mixer,controller}=setup();
 assert.equal(controller.currentState,'idle');
 controller.setState('walk');
 assert.equal(controller.currentAction.clip.name,'Walk');
 controller.setState('run');
 assert.equal(controller.currentAction.clip.name,'Sprint');
});

test('uses backward, crouch, and crawl clips',()=>{
 const {controller}=setup();
 controller.setState('walk_backward');
 assert.equal(controller.currentAction.clip.name,'Walk_Backwards');
 controller.setState('crouch_idle');
 assert.equal(controller.currentAction.clip.name,'Crouch_Idle');
 controller.setState('crouch_walk');
 assert.equal(controller.currentAction.clip.name,'Crouch_Walk');
 controller.setState('crawl');
 assert.equal(controller.currentAction.clip.name,'Crawl');
});

test('plays jump start before airborne loop and landing before locomotion',()=>{
 const {mixer,controller}=setup();
 controller.setState('jump_start');
 const start=mixer.currentAction;
 controller.setState('jump_air');
 assert.equal(controller.currentAction.clip.name,'Jump_Start');
 mixer.finishCurrent();
 assert.equal(controller.currentAction.clip.name,'Jump_air');
 controller.setState('jump_land');
 assert.equal(controller.currentAction.clip.name,'Jump_Land');
 controller.setState('walk');
 assert.equal(controller.currentAction.clip.name,'Jump_Land');
 mixer.finishCurrent();
 assert.equal(controller.currentAction.clip.name,'Walk');
});

test('does not restart the same animation every frame',()=>{
 const {mixer,controller}=setup();
 controller.setState('walk');
 const action=mixer.currentAction,plays=action.playCount;
 controller.setState('walk');
 assert.equal(action.playCount,plays);
});


test('maps UAL1 Standard library clip names to player movement states',()=>{
 const libraryClips=[
  'Idle_Loop','Walk_Loop','Walk_Formal_Loop','Sprint_Loop','Jump_Start',
  'Jump_Loop','Jump_Land','Crouch_Idle_Loop','Crouch_Fwd_Loop'
 ].map(name=>({name,duration:1}));
 const mixer=new FakeMixer();
 const controller=new PlayerAnimationController(mixer,libraryClips,{record(){}},2200,2201);
 assert.equal(controller.currentAction.clip.name,'Idle_Loop');
 controller.setState('walk');
 assert.equal(controller.currentAction.clip.name,'Walk_Loop');
 controller.setState('run');
 assert.equal(controller.currentAction.clip.name,'Sprint_Loop');
 controller.setState('jump_start');
 assert.equal(controller.currentAction.clip.name,'Jump_Start');
 mixer.finishCurrent();
 assert.equal(controller.currentAction.clip.name,'Jump_Loop');
 controller.setState('crouch_idle');
 assert.equal(controller.currentAction.clip.name,'Crouch_Idle_Loop');
 controller.setState('crouch_walk');
 assert.equal(controller.currentAction.clip.name,'Crouch_Fwd_Loop');
 controller.setState('crawl');
 assert.equal(controller.currentAction.clip.name,'Crouch_Fwd_Loop');
});
