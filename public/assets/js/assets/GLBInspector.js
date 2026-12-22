import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PropertyBinding} from 'three';

export class GLBInspector {
 static async inspect(url,diagnostics){
  const started=performance.now();
  let root=null;
  try{
   const gltf=await new GLTFLoader().loadAsync(url);root=gltf.scene;root.updateMatrixWorld(true);
   const bounds=new THREE.Box3().setFromObject(root),size=bounds.getSize(new THREE.Vector3());
   const findings={errors:[],warnings:[],information:[]};
   const meshes=[],skeletons=new Set(),skeletonKeys=new Set(),materials=new Set(),textures=new Set(),boneNames=new Set();
   let skinnedMeshCount=0,vertexCount=0,invalidWeightVertices=0,checkedWeightVertices=0,invalidBoneIndices=0;
   root.traverse(object=>{
    if(!object.isMesh)return;
    meshes.push(object);
    const geometry=object.geometry;
    const position=geometry?.getAttribute('position');
    if(!position||position.count===0)findings.errors.push(object.name+': mesh has no position vertices.');
    else vertexCount+=position.count;
    const list=Array.isArray(object.material)?object.material:[object.material];
    list.filter(Boolean).forEach(material=>{
     materials.add(material);
     for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
    });
    if(object.isSkinnedMesh){
     skinnedMeshCount++;
     if(object.skeleton){
      const skeletonKey=object.skeleton.bones.map(bone=>bone.uuid).join('|');
      if(!skeletonKeys.has(skeletonKey)){skeletonKeys.add(skeletonKey);skeletons.add(object.skeleton);}
      object.skeleton.bones.forEach(bone=>boneNames.add(bone.name||'(unnamed bone)'));
     }else findings.errors.push((object.name||'Skinned mesh')+': missing skeleton reference.');
    }
    const indices=geometry?.getAttribute('skinIndex'),weights=geometry?.getAttribute('skinWeight');
    if(indices&&weights){
     const sampleCount=Math.min(indices.count,100000);
     for(let i=0;i<sampleCount;i++){
      const sum=weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i);
      checkedWeightVertices++;
      if(!Number.isFinite(sum)||sum<0.98||sum>1.02)invalidWeightVertices++;
      if(object.skeleton){
       const jointIndices=[indices.getX(i),indices.getY(i),indices.getZ(i),indices.getW(i)];
       const jointWeights=[weights.getX(i),weights.getY(i),weights.getZ(i),weights.getW(i)];
       for(let j=0;j<4;j++)if(jointWeights[j]>0&&jointIndices[j]>=object.skeleton.bones.length)invalidBoneIndices++;
      }
     }
    }
   });
   const names=[...boneNames].map(name=>name.toLowerCase());
   const regions={
    hips:names.some(n=>/hips|pelvis|root/.test(n)),
    spine:names.some(n=>/spine|chest|torso/.test(n)),
    head:names.some(n=>/head|neck/.test(n)),
    arms:names.some(n=>/arm|shoulder|hand|wrist/.test(n)),
    legs:names.some(n=>/leg|thigh|calf|foot|ankle/.test(n))
   };
   const skeletonDetails=[...skeletons].map((skeleton,index)=>{
    const boneSet=new Set(skeleton.bones);
    const bones=skeleton.bones.map(bone=>({name:bone.name||'(unnamed)',parent:bone.parent?.name||null,parentInSkeleton:boneSet.has(bone.parent)}));
    const roots=bones.filter(bone=>!bone.parentInSkeleton).map(bone=>bone.name);
    if(roots.length>1)findings.warnings.push('Skeleton '+(index+1)+' has '+roots.length+' root bones; verify the intended hierarchy.');
    return {index:index+1,boneCount:bones.length,rootBones:roots,bones};
   });
   const clips=(gltf.animations||[]).map(clip=>{
    let unresolved=0;
    for(const track of clip.tracks){
     try{
      const parsed=PropertyBinding.parseTrackName(track.name);
      if(!PropertyBinding.findNode(root,parsed.nodeName))unresolved++;
     }catch{unresolved++;}
    }
    return {name:clip.name||'(unnamed)',duration:Number(clip.duration.toFixed(3)),tracks:clip.tracks.length,unresolved};
   });
   if(!meshes.length)findings.errors.push('No mesh objects were found in the GLB scene.');
   if(!skinnedMeshCount)findings.warnings.push('No skinned meshes found; this file is not directly usable as a skeletal avatar.');
   if(skeletons.size>1)findings.warnings.push('Multiple independent skeletons found ('+skeletons.size+').');
   if(skinnedMeshCount&&boneNames.size<15)findings.warnings.push('Skeleton has fewer than 15 named/unique bones; humanoid rig completeness may be limited.');
   for(const [region,present] of Object.entries(regions))if(skinnedMeshCount&&!present)findings.warnings.push('Humanoid bone region not recognized: '+region+'.');
   if(checkedWeightVertices&&invalidWeightVertices)findings.warnings.push(invalidWeightVertices+' of '+checkedWeightVertices+' sampled vertices have skin-weight sums outside 0.98–1.02.');
   if(invalidBoneIndices)findings.errors.push(invalidBoneIndices+' sampled non-zero skin influences reference bone indices outside their skeleton.');
   if(!clips.length)findings.warnings.push('No animation clips are embedded.');
   const unresolved=clips.reduce((sum,clip)=>sum+clip.unresolved,0);
   if(unresolved)findings.warnings.push(unresolved+' animation tracks target nodes that could not be resolved.');
   if(size.y<=0||!Number.isFinite(size.y))findings.errors.push('Model has invalid or zero height.');
   if(size.y>20||size.y<0.1)findings.warnings.push('Unusual native height ('+size.y.toFixed(3)+' scene units); check source scale.');
   if(size.x>size.y*1.5)findings.warnings.push('Model width is unusually large relative to its height.');
   if(!findings.errors.length)findings.information.push('Scene graph and mesh geometry passed basic structural checks.');
   findings.information.push(meshes.length+' meshes, '+vertexCount.toLocaleString()+' vertices, '+boneNames.size+' unique bone names.');
   findings.information.push(materials.size+' materials and '+textures.size+' referenced textures.');
   findings.information.push('Native bounds: '+size.x.toFixed(3)+' × '+size.y.toFixed(3)+' × '+size.z.toFixed(3)+' units; minimum Y '+bounds.min.y.toFixed(3)+'.');
   const avatarCompatible=skinnedMeshCount>0&&boneNames.size>=15&&findings.errors.length===0;
   const report={
    asset:url,meshCount:meshes.length,vertexCount,skinnedMeshCount,skeletonCount:skeletons.size,
    boneCount:boneNames.size,boneNames:[...boneNames].sort(),regions,
    skinWeights:{sampledVertices:checkedWeightVertices,invalidVertices:invalidWeightVertices,invalidBoneIndices},
    skeletons:skeletonDetails,
    animations:clips,materialCount:materials.size,textureCount:textures.size,
    dimensions:{width:size.x,height:size.y,depth:size.z,minY:bounds.min.y},
    compatibility:{avatar:avatarCompatible?'candidate':'not established',object:meshes.length&&!findings.errors.length?'candidate':'not established',
     equipment:meshes.length&&!findings.errors.length?'candidate':'not established'},
    findings
   };
   diagnostics?.record('candidate_glb_inspected',{asset:url,duration_ms:performance.now()-started,
    mesh_count:meshes.length,skeleton_count:skeletons.size,animation_count:clips.length,error_count:findings.errors.length,
    warning_count:findings.warnings.length});
   return report;
  }catch(error){
   diagnostics?.record('candidate_glb_inspection_failed',{asset:url,message:String(error.message||error).slice(0,240),
    duration_ms:performance.now()-started});
   throw new Error('GLB inspection failed: '+error.message,{cause:error});
  }finally{
   if(root)root.traverse(object=>{
    object.geometry?.dispose();
    if(object.material){const list=Array.isArray(object.material)?object.material:[object.material];list.forEach(material=>{
     for(const value of Object.values(material))if(value?.isTexture)value.dispose();material.dispose();
    });}
   });
  }
 }
}
