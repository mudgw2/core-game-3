import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {getAvatarOrientationCorrection} from './AvatarOrientation.js';
export class AvatarLoader {
 static async load(path,diagnostics,forwardAxis='positive-z'){
  const started=performance.now();
  try{
   const gltf=await new GLTFLoader().loadAsync(path),avatar=gltf.scene;avatar.userData.animationClips=gltf.animations||[];
   if(!avatar||avatar.children.length===0)throw new Error('GLB did not contain a visible scene.');
   avatar.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(avatar),size=bounds.getSize(new THREE.Vector3());
   if(!Number.isFinite(size.y)||size.y<=.001)throw new Error('GLB geometry has invalid height.');
   avatar.scale.multiplyScalar(1.8/size.y);avatar.updateMatrixWorld(true);
   const scaled=new THREE.Box3().setFromObject(avatar),center=scaled.getCenter(new THREE.Vector3());
   avatar.position.x-=center.x;avatar.position.z-=center.z;avatar.position.y-=scaled.min.y;
   const orientationCorrection=getAvatarOrientationCorrection(forwardAxis);
   avatar.rotation.y+=orientationCorrection;
   let meshes=0;avatar.traverse(o=>{if(o.isMesh){meshes++;o.castShadow=true;o.receiveShadow=true;}});
   diagnostics.record('avatar_asset_loaded',{asset:path,duration_ms:performance.now()-started,mesh_count:meshes,
    normalized_height:1.8,forward_axis:forwardAxis,orientation_correction_radians:orientationCorrection,
    animation_clips:(gltf.animations||[]).map(clip=>clip.name)});
   return avatar;
  }catch(error){diagnostics.record('avatar_asset_failed',{asset:path,message:String(error.message||error).slice(0,240),
    duration_ms:performance.now()-started});throw new Error('Unable to load avatar GLB: '+error.message,{cause:error});}
 }
}
