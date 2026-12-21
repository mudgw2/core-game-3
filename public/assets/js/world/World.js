import * as THREE from 'three';

export class World {
 constructor(){
  this.size=800;this.group=new THREE.Group();this.disposables=[];
  const floorGeometry=new THREE.PlaneGeometry(this.size,this.size);
  floorGeometry.rotateX(-Math.PI/2);
  const floorMaterial=new THREE.MeshStandardMaterial({color:0x354147,roughness:.92,metalness:.02});
  this.floor=new THREE.Mesh(floorGeometry,floorMaterial);
  this.floor.name='ModelTestFloor';this.floor.receiveShadow=true;this.group.add(this.floor);
  this.disposables.push(floorGeometry,floorMaterial);

  const grid=new THREE.GridHelper(this.size,this.size/5,0x9eaaa6,0x65747a);
  grid.position.y=.018;grid.material.transparent=true;grid.material.opacity=.38;
  grid.material.depthWrite=false;this.group.add(grid);
  this.disposables.push(grid.geometry,grid.material);

  for(const radius of [5,10,20]){
   const ring=new THREE.Mesh(new THREE.RingGeometry(radius-.025,radius+.025,128),
    new THREE.MeshBasicMaterial({color:radius===10?0xa6b8b0:0x788d8d,transparent:true,opacity:.68,side:THREE.DoubleSide}));
   ring.rotation.x=-Math.PI/2;ring.position.y=.035;ring.name='DistanceReference_'+radius;this.group.add(ring);
   this.disposables.push(ring.geometry,ring.material);
  }

  this.addMeasurementPosts();
 }
 addMeasurementPosts(){
  const poleMaterial=new THREE.MeshStandardMaterial({color:0xb8c5bf,roughness:.55,metalness:.25});
  const tickMaterial=new THREE.MeshStandardMaterial({color:0xd3b68a,roughness:.5,metalness:.15});
  this.disposables.push(poleMaterial,tickMaterial);
  for(const x of [-7,7]){
   const post=new THREE.Group();post.position.set(x,0,-7);
   const pole=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,1.8,10),poleMaterial);
   pole.position.y=.9;post.add(pole);
   for(const y of [.5,1,1.5,1.8]){
    const tick=new THREE.Mesh(new THREE.BoxGeometry(.42,.035,.07),tickMaterial);
    tick.position.set(x<0?.19:-.19,y,0);post.add(tick);
   }
   post.name='AvatarHeightReference_1_8m';this.group.add(post);
   this.disposables.push(pole.geometry,...post.children.slice(1).map(child=>child.geometry));
  }
 }
 getHeightAt(){return 0;}
 dispose(){
  for(const item of this.disposables)item.dispose();
  this.group.clear();
 }
}
