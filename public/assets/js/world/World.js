import * as THREE from 'three';
export class World {
 constructor(){
  this.size=800;this.group=new THREE.Group();const geometry=new THREE.PlaneGeometry(this.size,this.size,160,160);geometry.rotateX(-Math.PI/2);
  const p=geometry.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,this.getHeightAt(p.getX(i),p.getZ(i)));
  p.needsUpdate=true;geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({color:0x68716c,roughness:.96,metalness:.02});
  this.terrain=new THREE.Mesh(geometry,material);this.terrain.name='GeneratedDevelopmentTerrain';this.terrain.receiveShadow=true;this.group.add(this.terrain);
 }
 getHeightAt(x,z){return Math.sin(x*.009)*Math.cos(z*.011)*2.5+Math.sin((x+z)*.021)*.8+Math.cos(z*.034)*.35;}
 dispose(){this.terrain.geometry.dispose();this.terrain.material.dispose();this.group.clear();}
}
