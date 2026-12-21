import test from 'node:test';
import assert from 'node:assert/strict';
import {PlayerController} from '../../public/assets/js/player/PlayerController.js';

const handlers=new Map();
globalThis.HTMLElement=class HTMLElement {};
globalThis.addEventListener=(name,handler)=>handlers.set(name,handler);
globalThis.removeEventListener=name=>handlers.delete(name);
function key(type,code){
 const handler=handlers.get(type);
 handler?.({code,target:null,preventDefault(){}});
}
function setup(){
 const player={position:{x:0,y:0,z:0},positionSet(x,y,z){this.position={x,y,z};}};
 player.position.set=(x,y,z)=>{player.position.x=x;player.position.y=y;player.position.z=z;};
 const world={size:100,getHeightAt(){return 0;}},camera={yaw:0};
 const controller=new PlayerController(player,world,camera);
 return {player,controller};
}

test('WASD movement uses walking speed and backward locomotion',()=>{
 const {player,controller}=setup();
 key('keydown','KeyW');assert.equal(controller.update(.5),'walk');assert.equal(player.position.z,-4);
 key('keyup','KeyW');key('keydown','KeyS');key('keydown','ShiftLeft');assert.equal(controller.update(.5),'walk_backward');assert.equal(player.position.z,0);
 controller.dispose();
});

test('Shift increases movement speed and selects sprint animation',()=>{
 const {player,controller}=setup();
 key('keydown','KeyW');key('keydown','ShiftLeft');
 assert.equal(controller.update(.5),'run');assert.equal(player.position.z,-7);
 controller.dispose();
});

test('C crouches and X crawls at reduced speeds',()=>{
 const {player,controller}=setup();
 key('keydown','KeyW');key('keydown','KeyC');
 assert.equal(controller.update(.5),'crouch_walk');assert.equal(player.position.z,-1.6);
 key('keyup','KeyC');key('keydown','KeyX');
 assert.equal(controller.update(.5),'crawl');assert.equal(player.position.z,-2.45);
 controller.dispose();
});

test('Space performs a gravity-driven jump and returns to ground contact',()=>{
 const {player,controller}=setup();
 key('keydown','Space');assert.equal(controller.update(.016),'jump_start');assert.ok(player.position.y>0);
 key('keyup','Space');assert.equal(controller.update(.016),'jump_air');
 let landed=false;
 for(let i=0;i<40;i++){if(controller.update(.05)==='jump_land'){landed=true;break;}}
 assert.equal(landed,true);assert.equal(player.position.y,0);
 controller.dispose();
});

test('jump input is ignored while crouching or crawling',()=>{
 const {player,controller}=setup();
 key('keydown','KeyC');key('keydown','Space');
 assert.equal(controller.update(.016),'crouch_idle');assert.equal(player.position.y,0);
 controller.dispose();
});
