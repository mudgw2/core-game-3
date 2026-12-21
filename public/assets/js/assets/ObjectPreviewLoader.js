import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export class ObjectPreviewLoader {
 static async load(asset,diagnostics){
  const started=performance.now();
  try{
   const gltf=await new GLTFLoader().loadAsync(asset.url);
   const model=gltf.scene;
   if(!model||model.children.length===0)throw new Error('GLB did not contain a visible scene.');
   model.updateMatrixWorld(true);
   const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3());
   if(![size.x,size.y,size.z].every(Number.isFinite)||Math.max(size.x,size.y,size.z)<=.0001){
    throw new Error('GLB geometry has invalid dimensions.');
   }
   const center=bounds.getCenter(new THREE.Vector3());
   model.position.x-=center.x;model.position.z-=center.z;model.position.y-=bounds.min.y;
   model.traverse(object=>{if(object.isMesh){object.castShadow=true;object.receiveShadow=true;}});
   const preview=new THREE.Group();preview.name='ObjectInspection_'+asset.id;
   const radius=Math.max(.7,Math.min(2.5,Math.max(size.x,size.z)*.65));
   const platformGeometry=new THREE.CylinderGeometry(radius,radius,.24,48);
   const platformMaterial=new THREE.MeshStandardMaterial({color:0x59666a,roughness:.75,metalness:.2});
   const platform=new THREE.Mesh(platformGeometry,platformMaterial);
   platform.position.y=.12;platform.receiveShadow=true;preview.add(platform);
   model.position.y+=.24;preview.add(model);
   preview.position.x=3.6;
   preview.userData.dimensions={x:size.x,y:size.y,z:size.z};
   diagnostics?.record('object_preview_loaded',{asset:asset.url,duration_ms:performance.now()-started,
    dimensions:{x:size.x,y:size.y,z:size.z}});
   return preview;
  }catch(error){
   diagnostics?.record('object_preview_failed',{asset:asset.url,message:String(error.message||error).slice(0,240),
    duration_ms:performance.now()-started});
   throw new Error('Unable to load object GLB: '+error.message,{cause:error});
  }
 }
}
