import {AnimationMixer,Matrix4,PropertyBinding,Quaternion,QuaternionKeyframeTrack,Scene,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const MAX_GLB_BYTES=536870912;

function normalizeBoneName(name){
 return String(name||'').toLowerCase().replace(/^mixamorig[:_ -]?/,'').replace(/[^a-z0-9]/g,'');
}
function skinnedMeshes(root){
 const meshes=[];root.traverse(object=>{if(object.isSkinnedMesh&&object.skeleton)meshes.push(object);});
 return meshes;
}
function skeletonSignature(skeleton){
 return skeleton.bones.map(bone=>{
  const parent=bone.parent?.isBone?normalizeBoneName(bone.parent.name):'';
  return normalizeBoneName(bone.name)+'>'+parent;
 }).sort().join('|');
}
function consolidateDuplicateSkeletons(meshes,label){
 const canonical=meshes[0].skeleton;
 const signature=skeletonSignature(canonical);
 const canonicalIndex=new Map();
 canonical.bones.forEach((bone,index)=>{
  const key=normalizeBoneName(bone.name);
  if(!key||canonicalIndex.has(key))throw new Error(label+' has duplicate or unnamed bones; safe skeleton consolidation is not possible.');
  canonicalIndex.set(key,index);
 });
 for(const mesh of meshes.slice(1)){
  const oldSkeleton=mesh.skeleton;
  if(oldSkeleton===canonical)continue;
  if(skeletonSignature(oldSkeleton)!==signature||oldSkeleton.bones.length!==canonical.bones.length)
   throw new Error(label+' contains genuinely different skeleton hierarchies; automatic consolidation is unsafe.');
  const remap=oldSkeleton.bones.map(bone=>canonicalIndex.get(normalizeBoneName(bone.name)));
  if(remap.some(index=>!Number.isInteger(index)))
   throw new Error(label+' contains skeletons with different bone sets; automatic consolidation is unsafe.');
  const skinIndex=mesh.geometry?.getAttribute('skinIndex');
  if(!skinIndex)throw new Error(label+' has a skinned mesh without a skinIndex attribute.');
  const remapped=skinIndex.clone();
  for(let vertex=0;vertex<skinIndex.count;vertex++){
   for(let component=0;component<skinIndex.itemSize;component++){
    const oldIndex=skinIndex.getComponent(vertex,component);
    const nextIndex=remap[oldIndex];
    if(!Number.isInteger(nextIndex))throw new Error(label+' contains an invalid skin index during skeleton consolidation.');
    remapped.setComponent(vertex,component,nextIndex);
   }
  }
  mesh.geometry.setAttribute('skinIndex',remapped);
  mesh.bind(canonical,mesh.bindMatrix);
 }
 return canonical;
}


function matrixValues(matrix){return matrix.elements.map(value=>Number(value.toFixed(8)));}
function vectorValues(vector){return vector.toArray().map(value=>Number(value.toFixed(8)));}
function quaternionValues(quaternion){return quaternion.toArray().map(value=>Number(value.toFixed(8)));}
function boneDiagnostic(bone,index,skeleton){
 const inverse=skeleton.boneInverses?.[index]||null;
 return {
  index,name:bone.name,parent:bone.parent?.isBone?bone.parent.name:null,
  localPosition:vectorValues(bone.position),localQuaternion:quaternionValues(bone.quaternion),localScale:vectorValues(bone.scale),
  localMatrix:matrixValues(bone.matrix),worldMatrix:matrixValues(bone.matrixWorld),
  worldPosition:vectorValues(bone.getWorldPosition(bone.position.clone())),
  worldQuaternion:quaternionValues(bone.getWorldQuaternion(bone.quaternion.clone())),
  inverseBindMatrix:inverse?matrixValues(inverse):null
 };
}
function boneLength(bone){
 const child=bone.children.find(item=>item.isBone);
 return child?Number(child.position.length().toFixed(5)):0;
}
function collectBindDiagnostics(root,label){
 root.updateMatrixWorld(true);
 return skinnedMeshes(root).map((mesh,index)=>{
  mesh.updateMatrixWorld(true);
  if(mesh.geometry&&!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  const bounds=mesh.geometry?.boundingBox;
  return {
   mesh:mesh.name||label+' mesh '+(index+1),vertices:mesh.geometry?.getAttribute('position')?.count||0,
   skinIndex:mesh.geometry?.getAttribute('skinIndex')?.count||0,
   skinWeight:mesh.geometry?.getAttribute('skinWeight')?.count||0,
   bindMode:mesh.bindMode||'attached',
   bindMatrix:matrixValues(mesh.bindMatrix),
   bindMatrixInverse:matrixValues(mesh.bindMatrixInverse),
   meshLocalMatrix:matrixValues(mesh.matrix),
   meshWorldMatrix:matrixValues(mesh.matrixWorld),
   geometryBounds:bounds?{min:bounds.min.toArray().map(v=>Number(v.toFixed(8))),max:bounds.max.toArray().map(v=>Number(v.toFixed(8)))}:null,
   skeletonBoneCount:mesh.skeleton?.bones.length||0,
   inverseBindMatrices:mesh.skeleton?.boneInverses?.map(matrixValues)||[]
  };
 });
}
function buildCoreHumanoidDiagnostic(candidateRoot,referenceRoot){
 const candidateMeshes=skinnedMeshes(candidateRoot),referenceMeshes=skinnedMeshes(referenceRoot);
 if(!candidateMeshes.length||!referenceMeshes.length)throw new Error('CORE Humanoid diagnostics require skinned meshes in both GLBs.');
 const candidateSkeleton=candidateMeshes[0].skeleton,referenceSkeleton=referenceMeshes[0].skeleton;
 candidateRoot.updateMatrixWorld(true);referenceRoot.updateMatrixWorld(true);
 const referenceByName=new Map(referenceSkeleton.bones.map(bone=>[normalizeBoneName(bone.name),bone]));
 const bones=candidateSkeleton.bones.map((bone,index)=>{
  const ref=referenceByName.get(normalizeBoneName(bone.name));
  const referenceIndex=ref?referenceSkeleton.bones.indexOf(ref):-1;
  const angle=ref?2*Math.acos(Math.min(1,Math.abs(bone.quaternion.clone().normalize().dot(ref.quaternion.clone().normalize()))))*180/Math.PI:null;
  const worldAngle=ref?2*Math.acos(Math.min(1,Math.abs(bone.getWorldQuaternion(bone.quaternion.clone()).normalize().dot(ref.getWorldQuaternion(ref.quaternion.clone()).normalize()))))*180/Math.PI:null;
  return {
   ...boneDiagnostic(bone,index,candidateSkeleton),
   referenceIndex,
   referenceParent:ref?.parent?.isBone?ref.parent.name:null,
   localAngleDegrees:angle===null?null:Number(angle.toFixed(2)),
   worldAngleDegrees:worldAngle===null?null:Number(worldAngle.toFixed(2)),
   candidateChildLength:boneLength(bone),referenceChildLength:ref?boneLength(ref):null,
   referenceLocalPosition:ref?vectorValues(ref.position):null,
   referenceLocalQuaternion:ref?quaternionValues(ref.quaternion):null,
   referenceLocalScale:ref?vectorValues(ref.scale):null,
   referenceLocalMatrix:ref?matrixValues(ref.matrix):null,
   referenceWorldMatrix:ref?matrixValues(ref.matrixWorld):null,
   referenceWorldPosition:ref?vectorValues(ref.getWorldPosition(ref.position.clone())):null,
   referenceWorldQuaternion:ref?quaternionValues(ref.getWorldQuaternion(ref.quaternion.clone())):null,
   referenceInverseBindMatrix:referenceIndex>=0&&referenceSkeleton.boneInverses?.[referenceIndex]
    ?matrixValues(referenceSkeleton.boneInverses[referenceIndex]):null
  };
 });
 return {schema:'core-humanoid-bind-diagnostic-v1',createdAt:new Date().toISOString(),
  coordinateConvention:'Three.js column-major Matrix4.elements; vectors are XYZ; quaternions are XYZW.',
  candidate:{boneCount:candidateSkeleton.bones.length,rootWorldMatrix:matrixValues(candidateRoot.matrixWorld),meshes:collectBindDiagnostics(candidateRoot,'Candidate')},
  reference:{boneCount:referenceSkeleton.bones.length,rootWorldMatrix:matrixValues(referenceRoot.matrixWorld),meshes:collectBindDiagnostics(referenceRoot,'CORE Humanoid')},bones};
}


const MAX_BIND_POSE_DRIFT=0.0001;
function captureSkinnedVertexPositions(root){
 root.updateMatrixWorld(true);
 return skinnedMeshes(root).map((mesh,index)=>{
  mesh.skeleton.update();
  const count=mesh.geometry?.getAttribute('position')?.count||0;
  const positions=new Float32Array(count*3),vertex=new Vector3();
  for(let i=0;i<count;i++){
   mesh.getVertexPosition(i,vertex);
   positions[i*3]=vertex.x;positions[i*3+1]=vertex.y;positions[i*3+2]=vertex.z;
  }
  return {index,name:mesh.name||'',count,positions};
 });
}
function verifySkinnedVertexPositions(root,baseline,label){
 root.updateMatrixWorld(true);
 const meshes=skinnedMeshes(root);
 if(meshes.length!==baseline.length)return {passed:false,label,reason:'Skinned mesh count changed ('+baseline.length+' -> '+meshes.length+').',vertexCount:0,maxDeviation:null,rmsDeviation:null,tolerance:MAX_BIND_POSE_DRIFT};
 let vertexCount=0,maxDeviation=0,sumSquared=0;
 for(let meshIndex=0;meshIndex<meshes.length;meshIndex++){
  const mesh=meshes[meshIndex],before=baseline[meshIndex];
  const count=mesh.geometry?.getAttribute('position')?.count||0;
  if(count!==before.count||String(mesh.name||'')!==before.name){
   return {passed:false,label,reason:'Skinned mesh '+meshIndex+' changed identity or vertex count.',vertexCount,maxDeviation:null,rmsDeviation:null,tolerance:MAX_BIND_POSE_DRIFT};
  }
  mesh.skeleton.update();
  const vertex=new Vector3();
  for(let i=0;i<count;i++){
   mesh.getVertexPosition(i,vertex);
   const dx=vertex.x-before.positions[i*3],dy=vertex.y-before.positions[i*3+1],dz=vertex.z-before.positions[i*3+2];
   const distance=Math.hypot(dx,dy,dz);
   if(!Number.isFinite(distance))return {passed:false,label,reason:'Non-finite skinned vertex encountered in '+(mesh.name||('mesh '+meshIndex))+'.',vertexCount,maxDeviation:null,rmsDeviation:null,tolerance:MAX_BIND_POSE_DRIFT};
   maxDeviation=Math.max(maxDeviation,distance);sumSquared+=distance*distance;vertexCount++;
  }
 }
 const rmsDeviation=vertexCount?Math.sqrt(sumSquared/vertexCount):0;
 return {passed:maxDeviation<=MAX_BIND_POSE_DRIFT,label,vertexCount,
  maxDeviation:Number(maxDeviation.toFixed(8)),rmsDeviation:Number(rmsDeviation.toFixed(8)),
  tolerance:MAX_BIND_POSE_DRIFT};
}
function adaptCandidateRestPose(candidateRoot,referenceRoot){
 const candidateMeshes=skinnedMeshes(candidateRoot),referenceMeshes=skinnedMeshes(referenceRoot);
 if(!candidateMeshes.length||!referenceMeshes.length)throw new Error('CORE Humanoid rest-pose adaptation requires skinned meshes in both GLBs.');
 const candidateSkeleton=consolidateDuplicateSkeletons(candidateMeshes,'Candidate');
 const referenceSkeleton=consolidateDuplicateSkeletons(referenceMeshes,'CORE Humanoid reference');
 const referenceByName=new Map();
 for(const bone of referenceSkeleton.bones){
  const key=normalizeBoneName(bone.name);
  if(!key||referenceByName.has(key))throw new Error('CORE Humanoid reference contains duplicate or unnamed bones; safe adaptation is not possible.');
  referenceByName.set(key,bone);
 }
 const pairs=[],missing=[],parentMismatches=[];
 for(let index=0;index<candidateSkeleton.bones.length;index++){
  const bone=candidateSkeleton.bones[index],referenceBone=referenceByName.get(normalizeBoneName(bone.name));
  if(!referenceBone){missing.push(bone.name||'(unnamed)');continue;}
  const candidateParent=bone.parent?.isBone?normalizeBoneName(bone.parent.name):'';
  const referenceParent=referenceBone.parent?.isBone?normalizeBoneName(referenceBone.parent.name):'';
  if(candidateParent!==referenceParent)parentMismatches.push(bone.name||'(unnamed)');
  pairs.push({bone,referenceBone,index});
 }
 const coverage=pairs.length/Math.max(1,candidateSkeleton.bones.length);
 const hierarchy=1-parentMismatches.length/Math.max(1,pairs.length);
 if(coverage<0.95||hierarchy<0.95){
  throw new Error('CORE Humanoid rest-pose adaptation refused: '+pairs.length+'/'+candidateSkeleton.bones.length+' bones mapped ('+Math.round(coverage*100)+'%), '+Math.round(hierarchy*100)+'% parent agreement. Missing: '+missing.slice(0,8).join(', ')+'; parent mismatches: '+parentMismatches.slice(0,8).join(', ')+'. Candidate geometry and original file were not changed.');
 }
 candidateRoot.updateMatrixWorld(true);
 const baseline=captureSkinnedVertexPositions(candidateRoot);
 const oldWorld=candidateSkeleton.bones.map(bone=>new Matrix4().copy(bone.matrixWorld));
 const newInverses=candidateSkeleton.boneInverses.map(matrix=>matrix.clone());
 for(const {bone,referenceBone} of pairs){
  bone.position.copy(referenceBone.position);
  bone.quaternion.copy(referenceBone.quaternion);
  bone.scale.copy(referenceBone.scale);
 }
 candidateRoot.updateMatrixWorld(true);
 for(const {bone,index} of pairs){
  const newWorldInverse=new Matrix4().copy(bone.matrixWorld).invert();
  newInverses[index]=newWorldInverse.multiply(oldWorld[index]).multiply(candidateSkeleton.boneInverses[index]);
 }
 candidateSkeleton.boneInverses=newInverses;
 candidateSkeleton.update();
 candidateMeshes.forEach(mesh=>mesh.updateMatrixWorld(true));
 const preservation=verifySkinnedVertexPositions(candidateRoot,baseline,'In-memory rest-pose adaptation');
 const result={mapped:pairs.length,total:candidateSkeleton.bones.length,parentAgreement:Number(hierarchy.toFixed(4)),preservation};
 if(!preservation.passed){
  const error=new Error('CORE Humanoid rest-pose conversion was stopped because it changed the candidate skin at rest (maximum vertex drift '+preservation.maxDeviation+'; tolerance '+MAX_BIND_POSE_DRIFT+'). No processed GLB was saved.');
  error.bindPoseAdaptation=result;throw error;
 }
 return {result,baseline};
}

function validateCoreHumanoidRestPose(candidateRoot,referenceRoot){
 const candidateMeshes=skinnedMeshes(candidateRoot),referenceMeshes=skinnedMeshes(referenceRoot);
 if(!candidateMeshes.length||!referenceMeshes.length)throw new Error('CORE Humanoid compatibility check requires skinned meshes in both the candidate and the approved reference avatar.');
 const candidateSkeleton=consolidateDuplicateSkeletons(candidateMeshes,'Candidate');
 const referenceSkeleton=consolidateDuplicateSkeletons(referenceMeshes,'CORE Humanoid reference');
 const referenceByName=new Map();
 for(const bone of referenceSkeleton.bones){
  const key=normalizeBoneName(bone.name);
  if(!key||referenceByName.has(key))throw new Error('CORE Humanoid reference contains duplicate or unnamed bones; compatibility cannot be established safely.');
  referenceByName.set(key,bone);
 }
 let matched=0,parentMatches=0,orientationMatches=0;
 const missing=[],parentMismatches=[],orientationMismatches=[];
 for(const bone of candidateSkeleton.bones){
  const referenceBone=referenceByName.get(normalizeBoneName(bone.name));
  if(!referenceBone){missing.push(bone.name||'(unnamed)');continue;}
  matched++;
  const candidateParent=bone.parent?.isBone?normalizeBoneName(bone.parent.name):'';
  const referenceParent=referenceBone.parent?.isBone?normalizeBoneName(referenceBone.parent.name):'';
  if(candidateParent===referenceParent)parentMatches++;
  else parentMismatches.push((bone.name||'(unnamed)')+': candidate parent '+(bone.parent?.name||'(root)')+', CORE parent '+(referenceBone.parent?.name||'(root)'));
  const dot=Math.abs(bone.quaternion.clone().normalize().dot(referenceBone.quaternion.clone().normalize()));
  if(dot>=0.985)orientationMatches++;
  else orientationMismatches.push((bone.name||'(unnamed)')+': rest orientation differs by '+(2*Math.acos(Math.min(1,dot))*180/Math.PI).toFixed(1)+'°');
 }
 const coverage=matched/Math.max(1,candidateSkeleton.bones.length);
 const hierarchyCoverage=parentMatches/Math.max(1,matched);
 const orientationCoverage=orientationMatches/Math.max(1,matched);
 const failures=[];
 if(coverage<0.95)failures.push('bone coverage '+Math.round(coverage*100)+'% (requires 95%)');
 if(hierarchyCoverage<0.95)failures.push('parent hierarchy agreement '+Math.round(hierarchyCoverage*100)+'% (requires 95%)');
 if(orientationCoverage<0.95)failures.push('rest orientation agreement '+Math.round(orientationCoverage*100)+'% (requires 95%; tolerance 20°)');
 if(failures.length){
  const detail=[...missing.slice(0,5),...parentMismatches.slice(0,5),...orientationMismatches.slice(0,5)].join('; ');
  throw new Error('Candidate is not yet CORE Humanoid-compatible: '+failures.join(', ')+'. '+matched+'/'+candidateSkeleton.bones.length+' candidate bones matched. '+(detail?'Examples: '+detail+'.':'No individual mismatch details available.')+' The original candidate was not modified.');
 }
 return {matched,candidateBones:candidateSkeleton.bones.length,referenceBones:referenceSkeleton.bones.length,
  coverage,hierarchyCoverage,orientationCoverage};
}

function assertFiniteRig(root,label){
 root.updateMatrixWorld(true);
 const bones=[];
 root.traverse(object=>{if(object.isBone)bones.push(object);});
 if(!bones.length)throw new Error(label+' has no bones after processing.');
 for(const bone of bones){
  for(const value of [...bone.position.toArray(),...bone.quaternion.toArray(),...bone.scale.toArray()]){
   if(!Number.isFinite(value))throw new Error(label+' produced a non-finite transform on '+(bone.name||'unnamed bone')+'.');
  }
 }
}
function buildHierarchyAwareRotationTracks(clip,sourceRoot,targetRoot,sourceBones,targetBones){
 const sourceByName=new Map(sourceBones.map(bone=>[normalizeBoneName(bone.name),bone]));
 const targetByName=new Map(targetBones.map(bone=>[normalizeBoneName(bone.name),bone]));
 const sourceRestWorld=new Map(),targetRestWorld=new Map(),targetRestLocal=new Map();
 for(const [key,bone] of sourceByName)sourceRestWorld.set(key,bone.getWorldQuaternion(new Quaternion()).normalize());
 for(const [key,bone] of targetByName){
  targetRestWorld.set(key,bone.getWorldQuaternion(new Quaternion()).normalize());
  targetRestLocal.set(key,bone.quaternion.clone());
 }
 const times=new Set([0,clip.duration]);
 for(const track of clip.tracks)for(const time of track.times)if(Number.isFinite(time))times.add(Number(time));
 const sampleTimes=[...times].sort((a,b)=>a-b);
 if(sampleTimes.length<2)throw new Error('Animation "'+(clip.name||'unnamed')+'" has insufficient keyframe times for hierarchy-aware retargeting.');
 const animatedSourceRoot=SkeletonUtils.clone(sourceRoot);
 animatedSourceRoot.updateMatrixWorld(true);
 const animatedSourceBones=[];
 animatedSourceRoot.traverse(object=>{if(object.isBone)animatedSourceBones.push(object);});
 const animatedSourceByName=new Map(animatedSourceBones.map(bone=>[normalizeBoneName(bone.name),bone]));
 const depth=bone=>{let value=0;for(let parent=bone.parent;parent;parent=parent.parent)value++;return value;};
 const orderedTargetBones=[...targetBones].sort((a,b)=>depth(a)-depth(b));
 const mixer=new AnimationMixer(animatedSourceRoot);
 mixer.clipAction(clip).play();
 const valuesByBone=new Map(orderedTargetBones.map(bone=>[normalizeBoneName(bone.name),[]]));
 const inverse=new Quaternion(),delta=new Quaternion(),desiredWorld=new Quaternion(),parentWorld=new Quaternion(),local=new Quaternion();
 for(const time of sampleTimes){
  mixer.setTime(time);
  animatedSourceRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);
  for(const targetBone of orderedTargetBones){
   const key=normalizeBoneName(targetBone.name);
   const sourceBone=animatedSourceByName.get(key),sourceRest=sourceRestWorld.get(key),targetRest=targetRestWorld.get(key);
   if(!sourceBone||!sourceRest||!targetRest)throw new Error('Hierarchy-aware retargeting could not resolve the rest frame for '+targetBone.name+'.');
   const sourceAnimatedWorld=sourceBone.getWorldQuaternion(new Quaternion()).normalize();
   inverse.copy(sourceRest).invert();
   delta.copy(inverse).multiply(sourceAnimatedWorld).normalize();
   desiredWorld.copy(targetRest).multiply(delta).normalize();
   if(targetBone.parent)targetBone.parent.getWorldQuaternion(parentWorld).normalize();else parentWorld.identity();
   inverse.copy(parentWorld).invert();
   local.copy(inverse).multiply(desiredWorld).normalize();
   const previous=valuesByBone.get(key);
   if(previous.length>=4){
    const dot=local.x*previous[previous.length-4]+local.y*previous[previous.length-3]+local.z*previous[previous.length-2]+local.w*previous[previous.length-1];
    if(dot<0)local.set(-local.x,-local.y,-local.z,-local.w);
   }
   previous.push(local.x,local.y,local.z,local.w);
   targetBone.quaternion.copy(local);
   targetBone.updateMatrix();
   targetBone.updateMatrixWorld(true);
  }
 }
 mixer.stopAllAction();
 const rotationTracks=orderedTargetBones.map(bone=>new QuaternionKeyframeTrack(
  bone.name+'.quaternion',sampleTimes,valuesByBone.get(normalizeBoneName(bone.name))
 ));
 for(const bone of targetBones){
  const rest=targetRestLocal.get(normalizeBoneName(bone.name));
  if(rest)bone.quaternion.copy(rest);
  bone.updateMatrix();
 }
 targetRoot.updateMatrixWorld(true);
 return rotationTracks;
}

function retargetClipRelativeToRestPose(clip,sourceRoot,targetRoot,sourceBones,targetBones){
 const sourceByName=new Map(sourceBones.map(bone=>[normalizeBoneName(bone.name),bone]));
 const targetByName=new Map(targetBones.map(bone=>[normalizeBoneName(bone.name),bone]));
 const rotationTracks=buildHierarchyAwareRotationTracks(clip,sourceRoot,targetRoot,sourceBones,targetBones);
 const tracks=[],unresolved=[];
 let mappedBoneTracks=0;
 for(const sourceTrack of clip.tracks){
  let parsed;
  try{parsed=PropertyBinding.parseTrackName(sourceTrack.name);}
  catch(error){unresolved.push(sourceTrack.name);continue;}
  const key=normalizeBoneName(parsed.nodeName);
  const sourceBone=sourceByName.get(key),targetBone=targetByName.get(key);
  if(!sourceBone||!targetBone){unresolved.push(sourceTrack.name);continue;}
  const property=parsed.propertyName;
  if(!['position','quaternion','scale'].includes(property)||parsed.propertyIndex!==undefined&&parsed.propertyIndex!==null){
   throw new Error('Animation "'+(clip.name||'unnamed')+'" uses unsupported bone property "'+sourceTrack.name+'". Only full position, quaternion and scale tracks can be safely rest-pose retargeted.');
  }
  const track=sourceTrack.clone(),values=track.values,valueSize=track.getValueSize();
  if(sourceTrack.createInterpolant)track.createInterpolant=sourceTrack.createInterpolant;
  // Preserve the source animation's local rest-relative rotation delta,
  // then apply that delta to the target CORE Humanoid rest orientation.
  // Parent-frame conjugation introduced large local errors and compounded
  // those errors down the bone hierarchy, so it is deliberately not applied.
  const sourceRestInverse=sourceBone.quaternion.clone().normalize().invert();
  const targetRest=targetBone.quaternion.clone().normalize();
  const transformRotation=(rotation)=>targetRest.clone()
   .multiply(sourceRestInverse)
   .multiply(rotation)
   .normalize();
  if(!Number.isInteger(valueSize)||valueSize!==(property==='quaternion'?4:3))
   throw new Error('Animation "'+(clip.name||'unnamed')+'" has an unexpected '+property+' track width on '+sourceBone.name+'.');
  const cubic=values.length===track.times.length*valueSize*3;
  if(!cubic&&values.length!==track.times.length*valueSize)
   throw new Error('Animation "'+(clip.name||'unnamed')+'" has an unsupported keyframe layout on '+sourceBone.name+'.');
  if(property==='quaternion'){
   mappedBoneTracks++;
   continue;
  }else if(property==='position'){
   const slots=cubic?3:1,vector=new Vector3();
   if(sourceBone.parent?.isBone&&targetBone.parent?.isBone){
    // A child bone's local position defines its joint offset and therefore
    // its segment length. Retargeting those translations from another rig
    // was stretching limbs/fingers (even in the static A_TPose clip).
    // Keep every non-root joint at the CORE target rest offset. Standard
    // skeletal motion is carried by rotations; root translation remains
    // animated below for locomotion/root-motion clips.
    for(let keyIndex=0;keyIndex<track.times.length;keyIndex++){
     for(let slot=0;slot<slots;slot++){
      const index=(keyIndex*slots+slot)*3;
      if(cubic&&slot!==1){
       values[index]=0;values[index+1]=0;values[index+2]=0;
      }else{
       targetBone.position.toArray(values,index);
      }
     }
    }
   }else{
    // Root translation has no parent-joint length to preserve. Convert its
    // animated displacement relative to source rest into target root space.
    for(let keyIndex=0;keyIndex<track.times.length;keyIndex++){
     for(let slot=0;slot<slots;slot++){
      const index=(keyIndex*slots+slot)*3;
      vector.set(values[index],values[index+1],values[index+2]);
      if(!cubic||slot===1)vector.sub(sourceBone.position);
      // Root translations are already expressed in the source scene's root frame;\n      // both source and target roots have no bone parent-frame conversion.\n      vector.applyQuaternion(new Quaternion());
      if(!cubic||slot===1)vector.add(targetBone.position);
      vector.toArray(values,index);
     }
    }
   }
  }else{
   const sourceScale=sourceBone.scale,targetScale=targetBone.scale;
   if(Math.abs(sourceScale.x)<1e-8||Math.abs(sourceScale.y)<1e-8||Math.abs(sourceScale.z)<1e-8)
    throw new Error('Animation "'+(clip.name||'unnamed')+'" cannot retarget zero rest scale on '+sourceBone.name+'.');
   const ratio=[targetScale.x/sourceScale.x,targetScale.y/sourceScale.y,targetScale.z/sourceScale.z];
   for(let index=0;index<values.length;index+=3){
    values[index]*=ratio[0];values[index+1]*=ratio[1];values[index+2]*=ratio[2];
   }
  }
  track.name=targetBone.name+'.'+property;
  tracks.push(track);mappedBoneTracks++;
 }
 const coverage=mappedBoneTracks/Math.max(1,clip.tracks.length);
 if(mappedBoneTracks<8||coverage<0.95){
  throw new Error('Animation "'+(clip.name||'unnamed')+'" failed rest-relative retargeting: '+mappedBoneTracks+'/'+clip.tracks.length+' tracks mapped ('+Math.round(coverage*100)+'%). Unresolved tracks: '+unresolved.slice(0,8).join(', ')+'. No processed GLB was saved.');
 }
 tracks.push(...rotationTracks);\n const result=clip.clone();result.tracks=tracks;
 return {clip:result,mappedBoneTracks,sourceTrackCount:clip.tracks.length};
}
function normalizeExporterTrackBindings(clip,targetBones){
 const boneByName=new Map(targetBones.map(bone=>[bone.name,bone]));
 let converted=0;
 for(const track of clip.tracks){
  const match=track.name.match(/^\.bones\[([^\]]+)\]\.(position|quaternion|rotation|scale)(?:\[(\d+)\])?$/);
  if(!match)continue;
  const bone=boneByName.get(match[1]);
  if(!bone)throw new Error('Retargeted animation track references missing candidate bone "'+match[1]+'".');
  track.name=bone.name+'.'+match[2]+(match[3]!==undefined?'['+match[3]+']':'');
  converted++;
 }
 return converted;
}
function validateClipTargets(root,clip,stage='Retargeted'){
 if(!clip.tracks.length)throw new Error(stage+' clip "'+clip.name+'" contains no tracks.');
 for(const track of clip.tracks){
  for(const value of track.values)if(!Number.isFinite(value))throw new Error('Clip "'+clip.name+'" contains a non-finite keyframe value.');
  const parsed=PropertyBinding.parseTrackName(track.name);
  if(!PropertyBinding.findNode(root,parsed.nodeName))throw new Error('Clip "'+clip.name+'" references missing target "'+parsed.nodeName+'".');
 }
}
function testPlayback(root,clip){
 const testRoot=SkeletonUtils.clone(root);
 const mixer=new AnimationMixer(testRoot);
 try{
  const action=mixer.clipAction(clip);action.play();
  const duration=Math.max(0,clip.duration);
  for(const time of [0,duration*0.5,duration]){
   mixer.setTime(time);
   assertFiniteRig(testRoot,'Playback test for "'+clip.name+'"');
  }
 }finally{
  mixer.stopAllAction();
  mixer.uncacheRoot(testRoot);
 }
}
async function loadGlb(url,label){
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
 if(!response.ok)throw new Error(label+' download failed ('+response.status+').');
 const buffer=await response.arrayBuffer();
 if(buffer.byteLength<20||buffer.byteLength>MAX_GLB_BYTES)throw new Error(label+' GLB size is outside the supported 20-byte to 512-MB range.');
 const view=new DataView(buffer);
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buffer.byteLength)
  throw new Error(label+' is not a structurally valid GLB 2.0 file.');
 const baseUrl=new URL(url,window.location.origin).href;
 const gltf=await new GLTFLoader().parseAsync(buffer,baseUrl);
 return {buffer,gltf};
}

export class CandidateAnimationProcessor{
 async process({candidate,source,coreHumanoidReference,clipIndexes,onProgress=()=>{}}){
  if(!candidate?.url||candidate.category!=='candidate')throw new Error('The target must be an unapproved candidate GLB.');
  if(!source?.url)throw new Error('An animation source is required.');
  if(!coreHumanoidReference?.url||coreHumanoidReference.category!=='avatar')throw new Error('The approved CORE Humanoid reference avatar is required for compatibility validation.');
  if(!Array.isArray(clipIndexes)||!clipIndexes.length)throw new Error('Select at least one animation.');
  onProgress('Loading candidate and animation source GLBs…');
  const [candidateData,sourceData,referenceData]=await Promise.all([
   loadGlb(candidate.url,'Candidate'),
   loadGlb(source.url,'Animation source'),
   loadGlb(coreHumanoidReference.url,'CORE Humanoid reference')
  ]);
  const targetRoot=SkeletonUtils.clone(candidateData.gltf.scene);
  targetRoot.name=targetRoot.name||'ProcessedCandidate';
  targetRoot.updateMatrixWorld(true);
  sourceData.gltf.scene.updateMatrixWorld(true);
  referenceData.gltf.scene.updateMatrixWorld(true);
  onProgress('Checking candidate skeleton and neutral rest pose against CORE Humanoid…');
  // Adapt only the cloned candidate. Every skinned vertex is measured before and
  // after the rest-pose change; any visible bind-pose drift aborts before export.
  const coreDiagnostic=buildCoreHumanoidDiagnostic(targetRoot,referenceData.gltf.scene);
  let coreCompatibility,adaptation,bindPoseBaseline;
  try{
   const adapted=adaptCandidateRestPose(targetRoot,referenceData.gltf.scene);
   adaptation=adapted.result;bindPoseBaseline=adapted.baseline;
   coreCompatibility=validateCoreHumanoidRestPose(targetRoot,referenceData.gltf.scene);
  }catch(error){
   error.coreDiagnostic={...coreDiagnostic,bindPoseAdaptation:error.bindPoseAdaptation||null};
   throw error;
  }
  const targetMeshes=skinnedMeshes(targetRoot),sourceMeshes=skinnedMeshes(sourceData.gltf.scene);
  if(!targetMeshes.length)throw new Error('Candidate GLB has no usable skinned mesh.');
  if(!sourceMeshes.length)throw new Error('Animation source GLB has no usable skinned mesh.');
  const targetSkeleton=consolidateDuplicateSkeletons(targetMeshes,'Candidate');
  const sourceSkeleton=consolidateDuplicateSkeletons(sourceMeshes,'Animation source');
  const targetMesh=targetMeshes[0],sourceMesh=sourceMeshes[0];
  targetMesh.skeleton=targetSkeleton;
  sourceMesh.skeleton=sourceSkeleton;
  const sourceBones=sourceMesh.skeleton.bones,targetBones=targetMesh.skeleton.bones;
  const sourceByName=new Map();
  for(const bone of sourceBones){
   const key=normalizeBoneName(bone.name);
   if(key&&!sourceByName.has(key))sourceByName.set(key,bone);
  }
  // SkeletonUtils.retargetClip iterates target bones, looks up each target
  // bone name in options.names, then resolves that value in the source skeleton.
  // Its required mapping is therefore target-bone-name -> source-bone-name.
  const names={},matched=[];let parentMismatches=0;
  for(const bone of targetBones){
   const sourceBone=sourceByName.get(normalizeBoneName(bone.name));
   if(sourceBone){
    names[bone.name]=sourceBone.name;matched.push(bone);
    const sourceParent=sourceBone.parent?.isBone?normalizeBoneName(sourceBone.parent.name):'';
    const targetParent=bone.parent?.isBone?normalizeBoneName(bone.parent.name):'';
    if(sourceParent!==targetParent)parentMismatches++;
   }
  }
  const coverage=targetBones.length?matched.length/targetBones.length:0;
  if(matched.length<8||coverage<0.65)throw new Error('Retarget safety check failed: only '+matched.length+'/'+targetBones.length+' candidate bones map ('+Math.round(coverage*100)+'%).');
  if(parentMismatches/Math.max(1,matched.length)>0.35)throw new Error('Retarget safety check failed: '+parentMismatches+'/'+matched.length+' mapped bones have different parent relationships.');
  if(sourceData.gltf.animations.length===0)throw new Error('Animation source contains no animation clips.');
  const selected=[...new Set(clipIndexes.map(Number))].filter(index=>Number.isInteger(index)&&index>=0&&index<sourceData.gltf.animations.length);
  if(!selected.length)throw new Error('None of the selected animation indexes exist in the source GLB.');
  const retargeted=[];
  for(let position=0;position<selected.length;position++){
   const index=selected[position],original=sourceData.gltf.animations[index];
   if(!Number.isFinite(original.duration)||original.duration<=0)throw new Error('Selected clip "'+(original.name||index)+'" has an invalid duration.');
   onProgress('Retargeting '+(position+1)+' of '+selected.length+': '+(original.name||'Animation '+(index+1))+'…');
   // Apply source animation deltas to the target's CORE Humanoid rest pose.
   // Absolute source local rotations are never copied directly.
   const converted=retargetClipRelativeToRestPose(original,sourceData.gltf.scene,targetRoot,sourceBones,targetBones);
   const clip=converted.clip;
   clip.name=(original.name||'Animation '+(index+1)).replace(/[\\/]/g,' ').replace(/[\x00-\x1f]/g,' ').trim()||'Animation '+(index+1);
   validateClipTargets(targetRoot,clip);
   testPlayback(targetRoot,clip);
   retargeted.push(clip);
   onProgress('Validated '+clip.name+' using rest-relative transform conversion ('+converted.mappedBoneTracks+'/'+converted.sourceTrackCount+' tracks).');
  }
  // Restore every shared target skeleton to its adapted neutral bind pose
  // before exporting the candidate.
  const restoredSkeletons=new Set();
  for(const mesh of targetMeshes){
   if(mesh.skeleton&&!restoredSkeletons.has(mesh.skeleton)){
    mesh.skeleton.pose();
    restoredSkeletons.add(mesh.skeleton);
   }
  }
  targetRoot.updateMatrixWorld(true);
  for(const mesh of targetMeshes){
   mesh.updateMatrixWorld(true);
   mesh.skeleton.update();
  }
  const neutralPosePreservation=verifySkinnedVertexPositions(targetRoot,bindPoseBaseline,'Pre-export neutral bind pose');
  if(!neutralPosePreservation.passed){
   const error=new Error('Export stopped because animation retargeting did not restore the candidate to its neutral CORE Humanoid bind pose (maximum vertex drift '+(neutralPosePreservation.maxDeviation??'unknown')+'; tolerance '+MAX_BIND_POSE_DRIFT+'). No processed GLB was saved.');
   error.coreDiagnostic={...coreDiagnostic,bindPoseAdaptation:adaptation,preExportBindPosePreservation:neutralPosePreservation};
   throw error;
  }
  assertFiniteRig(targetRoot,'Retargeted candidate');
  onProgress('Exporting processed GLB…');
  const exportScene=new Scene();exportScene.name='CORE Processed Candidate';exportScene.add(targetRoot);
  // Preserve exact animation-source provenance inside the GLB scene extras so later
  // diagnostics can load the same source library and exact source clip indexes.
  exportScene.userData.coreAnimationProvenance={
   schema:'core-animation-provenance-v1',
   source:{id:source.id||null,name:source.name||'',category:source.category||'',url:source.url},
   clips:selected.map((sourceClipIndex,outputClipIndex)=>({
    outputClipIndex,outputClipName:retargeted[outputClipIndex]?.name||'',sourceClipIndex,
    sourceClipName:sourceData.gltf.animations[sourceClipIndex]?.name||''
   }))
  };
  const exported=await new GLTFExporter().parseAsync(exportScene,{binary:true,animations:retargeted,trs:true});
  if(!(exported instanceof ArrayBuffer)||exported.byteLength<20||exported.byteLength>MAX_GLB_BYTES)
   throw new Error('GLB exporter returned an invalid or oversized result.');
  const reloaded=await new GLTFLoader().parseAsync(exported,'');
  const reloadedMeshes=skinnedMeshes(reloaded.scene);
  if(!reloadedMeshes.length||reloaded.animations.length!==retargeted.length)
   throw new Error('Export verification failed: the reloaded GLB is missing its skeleton or selected animations.');
  const exportedBindPose=verifySkinnedVertexPositions(reloaded.scene,bindPoseBaseline,'Exported GLB bind pose');
  if(!exportedBindPose.passed){
   const error=new Error('Export verification stopped because the reloaded GLB changed the candidate skin at rest (maximum vertex drift '+(exportedBindPose.maxDeviation??'unknown')+'; tolerance '+MAX_BIND_POSE_DRIFT+'). No processed GLB was saved.');
   error.coreDiagnostic={...coreDiagnostic,bindPoseAdaptation:adaptation,exportedBindPosePreservation:exportedBindPose};
   throw error;
  }
  for(let index=0;index<reloaded.animations.length;index++){
   const clip=reloaded.animations[index],before=retargeted[index];
   if(!clip.tracks.length){
    const sample=before?.tracks.slice(0,8).map(track=>track.name).join(', ')||'(none)';
    throw new Error('Export verification failed: clip "'+(clip.name||before?.name||index)+'" reloaded with 0 tracks; it had '+(before?.tracks.length||0)+' tracks before export. Pre-export track samples: '+sample+'. The retargeted data existed, but GLTFExporter/GLTFLoader did not preserve its animation bindings.');
   }
   validateClipTargets(reloaded.scene,clip,'Exported');
  }
  testPlayback(reloaded.scene,reloaded.animations[0]);
  onProgress('Saving verified output as a separate candidate…');
  const sourceFilename=decodeURIComponent(new URL(candidate.url,window.location.origin).pathname.split('/').pop());
  const response=await fetch('/core-game-3/avatar-processing-save.php',{
   method:'POST',credentials:'same-origin',headers:{
    'Content-Type':'application/octet-stream',
    'X-CORE-Source-Filename':encodeURIComponent(sourceFilename),
    'X-CORE-Clip-Count':String(retargeted.length)
   },body:exported
  });
  let payload;
  try{payload=await response.json();}catch(error){throw new Error('Save endpoint returned an unreadable response ('+response.status+').');}
  if(!response.ok||!payload?.success){const details=payload?.error||'Could not save processed candidate.';const correlation=payload?.correlation_id?' (Reference: '+payload.correlation_id+')':'';throw new Error(details+correlation+' HTTP '+response.status+'. The original candidate was not modified.');}
  return {filename:payload.filename,url:payload.url,clipCount:retargeted.length,boneCount:targetBones.length,matchedBones:matched.length,coreCompatibility,adaptation,bytes:exported.byteLength,alreadyExists:payload.already_exists===true};
 }
}
