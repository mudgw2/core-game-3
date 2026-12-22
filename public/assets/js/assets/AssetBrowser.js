import {GLBInspector} from './GLBInspector.js?v=20261222-1';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {AnimationMixer,Box3,PropertyBinding,Quaternion,Vector3} from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {CandidateAnimationProcessor} from './CandidateAnimationProcessor.js?v=20261222-16';

const APPROVED_AVATAR_PREFIX = '/core-game-3/public/assets/models/avatars/';
const ANIMATION_LIBRARY_PREFIX = '/core-game-3/public/assets/animations/libraries/';

export class AssetBrowser {
 constructor({endpoint,list,status,search,filters,selectionStatus,reportElement,onSelectAvatar,onSelectObject,onSelectCandidate,defaultAvatar}){
  Object.assign(this,{endpoint,list,status,search,filters,selectionStatus,reportElement,onSelectAvatar,onSelectObject,onSelectCandidate,defaultAvatar});
  this.assets=[];this.category='avatar';this.discoveryReports=new Map();this.selectedAvatarUrl=defaultAvatar;this.selectedObjectId=null;this.busyId=null;this.candidateReports=new Map();this.animationModal=null;this.coreAnimationClips=null;this.processingPreflight=null;this.animationLibraryCompatibility=new Map();this.animationProcessor=new CandidateAnimationProcessor();
  this.onSearch=()=>this.render();this.onFilter=event=>{
   const button=event.target.closest('button[data-category]');if(!button)return;
   this.category=button.dataset.category;
   this.filters.querySelectorAll('button').forEach(item=>item.classList.toggle('active',item===button));
   this.render();
  };
  this.search.addEventListener('input',this.onSearch);this.filters.addEventListener('click',this.onFilter);
 }
 async load(){
  this.status.textContent='Discovering GLB models…';
  try{
   const response=await fetch(this.endpoint,{headers:{Accept:'application/json'},cache:'no-store'});
   if(!response.ok)throw new Error('Asset catalog request failed ('+response.status+').');
   const payload=await response.json();
   if(!payload||!Array.isArray(payload.assets))throw new Error('Asset catalog returned an invalid response.');
   this.assets=payload.assets.filter(asset=>asset&&typeof asset.id==='string'&&typeof asset.url==='string'
    &&typeof asset.name==='string'&&['avatar','object','equipment','candidate','discovery','animation_library'].includes(asset.category)
    &&(asset.category!=='avatar'||asset.url.startsWith(APPROVED_AVATAR_PREFIX)));
   this.updateFilterCounts();
   const candidateCount=this.assets.filter(asset=>asset.category==='candidate').length;
   this.status.textContent=this.assets.length+' GLB model'+(this.assets.length===1?'':'s')+' available · '+candidateCount+' candidate'+(candidateCount===1?'':'s')+'.';
   this.render();
   const current=this.assets.find(asset=>asset.url===this.defaultAvatar);
   if(current)this.selectionStatus.textContent='Current avatar: '+current.name;
  }catch(error){
   this.status.textContent='Unable to load model catalog: '+error.message;
   this.list.replaceChildren();
   const empty=document.createElement('p');empty.className='asset-empty';
   empty.textContent='The catalog could not be read. Check the browser diagnostics and the assets.php response.';
   this.list.append(empty);
  }
 }
 updateFilterCounts(){
  const labels={avatar:'Avatars',object:'Objects',equipment:'Equipment',candidate:'Candidates',discovery:'Discover'};
  for(const button of this.filters.querySelectorAll('button[data-category]')){
   const category=button.dataset.category;
   const count=this.assets.filter(asset=>asset.category===category).length;
   button.textContent=(labels[category]||category)+' ('+count+')';
   button.setAttribute('aria-label',(labels[category]||category)+', '+count+' models');
  }
 }
 render(){
  const query=this.search.value.trim().toLowerCase();
  const filtered=this.assets.filter(asset=>asset.category===this.category
   &&(!query||asset.name.toLowerCase().includes(query)||asset.source.toLowerCase().includes(query)));
  this.list.replaceChildren();
  if(!filtered.length){
   const empty=document.createElement('p');empty.className='asset-empty';
   empty.textContent=query?'No models match this search.':this.category==='discovery'?'No GLB files found. Place unimported GLBs in public/assets/animation-discovery/ and refresh.':this.category==='candidate'
    ?'No candidates yet. Copy .glb files into public/assets/model-candidates/ and refresh.'
    :'No approved models in this category. Add approved GLB files to the matching CORE 3 model folder, then refresh.';
   this.list.append(empty);return;
  }
  for(const asset of filtered){
   const row=document.createElement('div');row.className='asset-item-row';
   const button=document.createElement('button');button.type='button';button.className='asset-item';
   const selected=asset.category==='avatar'?asset.url===this.selectedAvatarUrl:asset.id===this.selectedObjectId;
   button.classList.toggle('selected',selected);button.disabled=this.busyId===asset.id;
   const icon=document.createElement('span');icon.className='asset-item-icon';icon.textContent=asset.category==='avatar'?'AV':asset.category==='equipment'?'EQ':asset.category==='candidate'?'TEST':asset.category==='discovery'?'AN':'OB';
   const copy=document.createElement('span');copy.className='asset-item-copy';
   const name=document.createElement('span');name.className='asset-item-name';name.textContent=asset.name;
   const source=document.createElement('span');source.className='asset-item-source';source.textContent=asset.source+' · '+this.formatSize(asset.size_bytes);
   copy.append(name,source);button.append(icon,copy);
   button.addEventListener('click',()=>this.select(asset));row.append(button);
   if(asset.category==='discovery'){
    const report=this.discoveryReports.get(asset.id);
    if(report){
     const badge=document.createElement('span');badge.className='discovery-type-badge';badge.textContent=report.classificationLabel;row.append(badge);
     if(report.tested&&report.importable===true&&report.validation?.status==='passed'){const action=document.createElement('button');action.type='button';action.className='candidate-animation-action';action.textContent='Import Library';action.addEventListener('click',()=>this.importAnimationLibrary(asset,report,action));row.append(action);}else{const action=document.createElement('button');action.type='button';action.className='candidate-animation-action';action.textContent=report.testing?'Testing…':'Test Library';action.disabled=!!report.testing;action.addEventListener('click',()=>this.testAnimationLibrary(asset,report,action));row.append(action);}
    }
   }
   if(asset.category==='candidate'){
    const remove=document.createElement('button');remove.type='button';remove.className='candidate-delete-action';
    remove.textContent='Delete';remove.setAttribute('aria-label','Delete candidate '+asset.name);
    remove.disabled=this.busyId===asset.id;remove.addEventListener('click',event=>{event.stopPropagation();this.deleteCandidate(asset,remove);});
    row.append(remove);
    const candidatePath=decodeURIComponent(new URL(asset.url,window.location.origin).pathname);
    if(/-processed-[a-f0-9]{8,}/i.test(asset.name+' '+candidatePath)){
     const diagnose=document.createElement('button');diagnose.type='button';diagnose.className='candidate-animation-action';
     diagnose.textContent='Analyze Retargeting';diagnose.setAttribute('aria-label','Analyze retargeted animation data for '+asset.name);
     diagnose.addEventListener('click',event=>{event.stopPropagation();this.diagnoseProcessedCandidate(asset,diagnose);});
     row.append(diagnose);
    }
    const report=this.candidateReports.get(asset.id);
    if(report&&!this.hasValidAnimations(report)){
     const action=document.createElement('button');action.type='button';
     action.className='candidate-animation-action';action.textContent='+ Animations';
     action.setAttribute('aria-label','Prepare animations for '+asset.name);
     action.addEventListener('click',()=>this.openAnimationModal(asset,report));
     row.append(action);
    }
   }
   this.list.append(row);
  }
 }
 async diagnoseProcessedCandidate(asset,button){
  if(this.busyId===asset.id)return;
  const filename=decodeURIComponent(new URL(asset.url,window.location.origin).pathname.split('/').pop());
  const match=filename.match(/^(.+?)-processed-[a-f0-9]{8,}(?:-[a-f0-9]+)?\.glb$/i);
  if(!match){this.status.textContent='Cannot determine the original candidate filename for '+asset.name+'.';return;}
  const originalName=match[1]+'.glb';
  const original=this.assets.find(item=>item.category==='candidate'&&decodeURIComponent(new URL(item.url,window.location.origin).pathname.split('/').pop())===originalName);
  const reference=this.assets.find(item=>item.category==='avatar'&&/core[-_ ]?humanoid/i.test(item.name+' '+item.url));
  if(!original||!reference){this.status.textContent='Retarget diagnostic needs the original candidate ('+originalName+') and approved CORE Humanoid reference in the asset catalog.';return;}
  this.busyId=asset.id;button.disabled=true;button.textContent='Analyzing…';
  this.status.textContent='Measuring local transforms, joint lengths, and avatar bounds across all animation samples…';
  try{
   const loader=new GLTFLoader();
   const [processed,source,core]=await Promise.all([loader.loadAsync(asset.url),loader.loadAsync(original.url),loader.loadAsync(reference.url)]);
   const provenance=processed.scene.userData?.coreAnimationProvenance||null;
   let animationSourceGltf=null,animationSourceAsset=null;
   if(provenance?.schema==='core-animation-provenance-v1'&&typeof provenance.source?.url==='string'){
    const sourceUrl=new URL(provenance.source.url,window.location.origin);
    const allowedSource=sourceUrl.origin===window.location.origin&&(
     sourceUrl.pathname.startsWith(ANIMATION_LIBRARY_PREFIX)||sourceUrl.pathname.startsWith(APPROVED_AVATAR_PREFIX));
    if(allowedSource){
     animationSourceAsset=this.assets.find(item=>item.url===provenance.source.url)||{
      id:provenance.source.id||'recorded-animation-source',name:provenance.source.name||'Recorded animation source',
      category:provenance.source.category||'unknown',url:provenance.source.url
     };
     animationSourceGltf=await loader.loadAsync(sourceUrl.href);
    }
   }
   const meshes=root=>{const list=[];root.traverse(object=>{if(object.isSkinnedMesh&&object.skeleton)list.push(object);});return list;};
   const bonesIn=root=>{const list=[];root.traverse(object=>{if(object.isBone)list.push(object);});return list;};
   const bounds=root=>{
    root.updateMatrixWorld(true);
    const box=new Box3().setFromObject(root),size=new Vector3();
    if(box.isEmpty())return null;
    box.getSize(size);
    return {min:box.min.toArray().map(v=>Number(v.toFixed(5))),max:box.max.toArray().map(v=>Number(v.toFixed(5))),size:size.toArray().map(v=>Number(v.toFixed(5))),height:Number(size.y.toFixed(5)),width:Number(size.x.toFixed(5)),depth:Number(size.z.toFixed(5))};
   };
   const worldPosition=bone=>{const point=new Vector3();bone.getWorldPosition(point);return point;};
   const boneRestMetrics=root=>{
    root.updateMatrixWorld(true);
    const skinned=meshes(root)[0],skeleton=skinned?.skeleton;
    if(!skeleton)return [];
    return skeleton.bones.map(bone=>{
     const world=worldPosition(bone),parent=bone.parent?.isBone?worldPosition(bone.parent):null;
     return {bone:bone.name,parent:bone.parent?.isBone?bone.parent.name:null,
      localPosition:bone.position.toArray().map(v=>Number(v.toFixed(5))),
      localScale:bone.scale.toArray().map(v=>Number(v.toFixed(5))),
      worldPosition:world.toArray().map(v=>Number(v.toFixed(5))),
      parentDistance:parent?Number(world.distanceTo(parent).toFixed(5)):null};
    });
   };
   const processedMeshes=meshes(processed.scene),sourceMeshes=meshes(source.scene),coreMeshes=meshes(core.scene);
   if(!processedMeshes.length||!sourceMeshes.length||!coreMeshes.length)throw new Error('One of the three GLBs has no skinned meshes.');
   const processedSkeleton=processedMeshes[0].skeleton,sourceSkeleton=sourceMeshes[0].skeleton,coreSkeleton=coreMeshes[0].skeleton;
   const sourceMap=new Map(sourceSkeleton.bones.map(bone=>[bone.name,bone]));
   const coreMap=new Map(coreSkeleton.bones.map(bone=>[bone.name,bone]));
   const worldQuaternion=bone=>bone.getWorldQuaternion(new Quaternion()).normalize();
   const worldTransformMap=root=>{
    root.updateMatrixWorld(true);
    const map=new Map();
    for(const bone of bonesIn(root)){
     const parent=bone.parent?.isBone?bone.parent:null;
     map.set(bone.name,{worldQuaternion:worldQuaternion(bone),parentWorldQuaternion:parent?worldQuaternion(parent):null});
    }
    return map;
   };
   processed.scene.updateMatrixWorld(true);source.scene.updateMatrixWorld(true);core.scene.updateMatrixWorld(true);
   const processedWorldRest=worldTransformMap(processed.scene),sourceWorldRest=worldTransformMap(source.scene),coreWorldRest=worldTransformMap(core.scene);
   const quaternionArray=q=>q?q.toArray().map(v=>Number(v.toFixed(7))):null;
   const bones=processedSkeleton.bones.map((bone,index)=>{
    const original=sourceMap.get(bone.name),coreBone=coreMap.get(bone.name);
    return {index,name:bone.name,parent:bone.parent?.isBone?bone.parent.name:null,
     restQuaternion:quaternionArray(bone.quaternion),
     originalRestQuaternion:quaternionArray(original?.quaternion),
     coreRestQuaternion:quaternionArray(coreBone?.quaternion),
     restWorldQuaternion:quaternionArray(processedWorldRest.get(bone.name)?.worldQuaternion),
     originalRestWorldQuaternion:quaternionArray(sourceWorldRest.get(bone.name)?.worldQuaternion),
     coreRestWorldQuaternion:quaternionArray(coreWorldRest.get(bone.name)?.worldQuaternion),
     parentRestWorldQuaternion:quaternionArray(processedWorldRest.get(bone.name)?.parentWorldQuaternion),
     originalParentRestWorldQuaternion:quaternionArray(sourceWorldRest.get(bone.name)?.parentWorldQuaternion),
     coreParentRestWorldQuaternion:quaternionArray(coreWorldRest.get(bone.name)?.parentWorldQuaternion),
     restLocalPosition:bone.position.toArray().map(v=>Number(v.toFixed(6))),
     originalRestLocalPosition:original?.position.toArray().map(v=>Number(v.toFixed(6)))||null,
     coreRestLocalPosition:coreBone?.position.toArray().map(v=>Number(v.toFixed(6)))||null,
     restLocalScale:bone.scale.toArray().map(v=>Number(v.toFixed(6))),
     originalRestLocalScale:original?.scale.toArray().map(v=>Number(v.toFixed(6)))||null,
     coreRestLocalScale:coreBone?.scale.toArray().map(v=>Number(v.toFixed(6)))||null
    };
   });
   const captureTransforms=(boneList,rest)=>{
    const result=[];
    for(const bone of boneList){
     const base=rest.get(bone.name),current=bone.quaternion.clone().normalize();
     const dot=Math.min(1,Math.abs(base.quaternion.clone().normalize().dot(current)));
     const deltaQuaternion=base.quaternion.clone().normalize().invert().multiply(current).normalize();
     const currentWorldQuaternion=worldQuaternion(bone);
     const worldDeltaQuaternion=base.worldQuaternion.clone().invert().multiply(currentWorldQuaternion).normalize();
     const worldDot=Math.min(1,Math.abs(base.worldQuaternion.dot(currentWorldQuaternion)));
     const world=worldPosition(bone),parent=bone.parent?.isBone?worldPosition(bone.parent):null;
     const localDelta=bone.position.clone().sub(base.position);
     result.push({bone:bone.name,
      position:bone.position.toArray().map(v=>Number(v.toFixed(5))),
      positionDelta:localDelta.toArray().map(v=>Number(v.toFixed(5))),
      scale:bone.scale.toArray().map(v=>Number(v.toFixed(5))),
      scaleRatio:bone.scale.clone().divide(base.scale).toArray().map(v=>Number(v.toFixed(5))),
      worldPosition:world.toArray().map(v=>Number(v.toFixed(5))),
      parentDistance:parent?Number(world.distanceTo(parent).toFixed(5)):null,
      quaternion:current.toArray().map(v=>Number(v.toFixed(6))),
      deltaQuaternion:deltaQuaternion.toArray().map(v=>Number(v.toFixed(7))),
      worldQuaternion:currentWorldQuaternion.toArray().map(v=>Number(v.toFixed(7))),
      worldDeltaQuaternion:worldDeltaQuaternion.toArray().map(v=>Number(v.toFixed(7))),
      rotationDeltaDegrees:Number((2*Math.acos(dot)*180/Math.PI).toFixed(2)),
      worldRotationDeltaDegrees:Number((2*Math.acos(worldDot)*180/Math.PI).toFixed(2))
     });
    }
    return result;
   };
   const normalizeBone=name=>String(name||'').toLowerCase().replace(/^mixamorig[:_ -]?/,'').replace(/[^a-z0-9]/g,'');
   const quaternionError=(a,b)=>{
    const qa=new Quaternion().fromArray(a).normalize(),qb=new Quaternion().fromArray(b).normalize();
    return Number((2*Math.acos(Math.min(1,Math.abs(qa.dot(qb))))*180/Math.PI).toFixed(3));
   };
   const analysis=[],sampleFractions=[0,0.25,0.5,0.75,1];
   for(const clip of processed.animations){
    const clone=SkeletonUtils.clone(processed.scene),cloneBones=bonesIn(clone);
    if(!cloneBones.length)continue;
    clone.updateMatrixWorld(true);const rest=new Map(cloneBones.map(bone=>[bone.name,{position:bone.position.clone(),quaternion:bone.quaternion.clone(),scale:bone.scale.clone(),worldQuaternion:worldQuaternion(bone)}]));
    const mixer=new AnimationMixer(clone),action=mixer.clipAction(clip);action.play();
    const outputClipIndex=processed.animations.indexOf(clip);
    const clipSource=provenance?.clips?.find(item=>Number(item.outputClipIndex)===outputClipIndex)||null;
    const sourceClipIndex=Number(clipSource?.sourceClipIndex);
    const sourceClip=Number.isInteger(sourceClipIndex)&&sourceClipIndex>=0
     ?animationSourceGltf?.animations?.[sourceClipIndex]||null:null;
    let sourceClone=null,sourceBones=[],sourceMixer=null,sourceRest=null;
    if(sourceClip&&animationSourceGltf){
     sourceClone=SkeletonUtils.clone(animationSourceGltf.scene);
     sourceBones=bonesIn(sourceClone);
     if(sourceBones.length>=8){
      sourceClone.updateMatrixWorld(true);sourceRest=new Map(sourceBones.map(bone=>[bone.name,{position:bone.position.clone(),quaternion:bone.quaternion.clone(),scale:bone.scale.clone(),worldQuaternion:worldQuaternion(bone)}]));
      sourceMixer=new AnimationMixer(sourceClone);sourceMixer.clipAction(sourceClip).play();
     }else sourceClone=null;
    }
    const samples=[];
    for(const fraction of sampleFractions){
     const sampleTime=Math.max(0,clip.duration*fraction);
     mixer.setTime(sampleTime);clone.updateMatrixWorld(true);
     const transforms=captureTransforms(cloneBones,rest);
     const rotations=transforms.map(item=>({bone:item.bone,q:item.quaternion,deltaDegrees:item.rotationDeltaDegrees}));
     let sourceComparison=null;
     if(sourceClip&&sourceMixer&&sourceClone&&sourceBones.length){
      sourceMixer.setTime(Math.max(0,sourceClip.duration*fraction));sourceClone.updateMatrixWorld(true);
      const sourceTransforms=captureTransforms(sourceBones,sourceRest);
      const sourceByName=new Map(sourceTransforms.map(item=>[normalizeBone(item.bone),item]));
      const comparisons=[];
      for(const target of transforms){
       const sourceBone=sourceByName.get(normalizeBone(target.bone));
       if(!sourceBone)continue;
       comparisons.push({bone:target.bone,sourceDelta:sourceBone.deltaQuaternion,processedDelta:target.deltaQuaternion,
        localErrorDegrees:quaternionError(sourceBone.deltaQuaternion,target.deltaQuaternion),
        sourceWorldDelta:sourceBone.worldDeltaQuaternion,processedWorldDelta:target.worldDeltaQuaternion,
        worldErrorDegrees:quaternionError(sourceBone.worldDeltaQuaternion,target.worldDeltaQuaternion)});
      }
      const localErrors=comparisons.map(item=>item.localErrorDegrees).sort((x,y)=>x-y);
      const worldErrors=comparisons.map(item=>item.worldErrorDegrees).sort((x,y)=>x-y);
      sourceComparison={sourceAsset:animationSourceAsset?.name||provenance?.source?.name||'',sourceClip:sourceClip.name,sourceClipIndex,sourceTrackCount:sourceClip.tracks.length,comparedBoneCount:comparisons.length,
       maxErrorDegrees:localErrors.length?localErrors[localErrors.length-1]:null,
       meanErrorDegrees:localErrors.length?Number((localErrors.reduce((sum,value)=>sum+value,0)/localErrors.length).toFixed(3)):null,
       maxWorldErrorDegrees:worldErrors.length?worldErrors[worldErrors.length-1]:null,
       meanWorldErrorDegrees:worldErrors.length?Number((worldErrors.reduce((sum,value)=>sum+value,0)/worldErrors.length).toFixed(3)):null,
       worstWorldBones:comparisons.slice().sort((x,y)=>y.worldErrorDegrees-x.worldErrorDegrees).slice(0,12),
       worstBones:comparisons.slice().sort((x,y)=>y.localErrorDegrees-x.localErrorDegrees).slice(0,12)};
     }
     const distances=transforms.filter(item=>item.parentDistance!==null).map(item=>item.parentDistance);
     samples.push({fraction,animatedBoneCount:rotations.filter(item=>item.deltaDegrees>0.5).length,
      maxDeltaDegrees:Math.max(0,...rotations.map(item=>item.deltaDegrees)),
      maxLocalPositionDelta:Math.max(0,...transforms.map(item=>Math.hypot(...item.positionDelta))),
      minJointDistance:distances.length?Number(Math.min(...distances).toFixed(5)):null,
      maxJointDistance:distances.length?Number(Math.max(...distances).toFixed(5)):null,
      avatarBounds:bounds(clone),rotations,transforms,sourceComparison});
    }
    analysis.push({name:clip.name,duration:Number(clip.duration.toFixed(5)),trackCount:clip.tracks.length,
     trackNames:clip.tracks.map(track=>track.name),sourceClipMatched:!!sourceClip,
     sourceClipIndex:Number.isInteger(sourceClipIndex)?sourceClipIndex:null,sourceClipName:clipSource?.sourceClipName||null,samples});
    mixer.stopAllAction();mixer.uncacheRoot(clone);
    if(sourceMixer&&sourceClone){sourceMixer.stopAllAction();sourceMixer.uncacheRoot(sourceClone);}
   }
   const diagnostic={
    schema:'core-humanoid-bind-diagnostic-v6',createdAt:new Date().toISOString(),
    animationSource:provenance?.source||null,
    animationSourceBoneCount:animationSourceGltf?bonesIn(animationSourceGltf.scene).length:0,
    sourceComparisonStatus:animationSourceGltf&&bonesIn(animationSourceGltf.scene).length>=8?'exact-source-glb-bone-hierarchy-available':'source-bone-hierarchy-missing-or-unavailable',
    coordinateConvention:'Three.js local positions/scales; world positions and joint distances in scene coordinates; quaternion XYZW; sample fractions normalized to clip duration.',
    bones,
    restMetrics:{processed:boneRestMetrics(processed.scene),original:boneRestMetrics(source.scene),coreHumanoid:boneRestMetrics(core.scene)},
    restBounds:{processed:bounds(processed.scene),original:bounds(source.scene),coreHumanoid:bounds(core.scene)},
    processedCandidate:{name:asset.name,url:asset.url,clipCount:processed.animations.length,meshCount:processedMeshes.length,boneCount:processedSkeleton.bones.length},
    originalCandidate:{name:original.name,meshCount:sourceMeshes.length,boneCount:sourceSkeleton.bones.length},
    coreHumanoid:{name:reference.name,meshCount:coreMeshes.length,boneCount:coreSkeleton.bones.length},
    animationAnalysis:analysis
   };
   const response=await fetch('/core-game-3/avatar-bind-diagnostic.php',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},
    body:JSON.stringify({candidate:asset.name,error:'Post-export retargeting transform and proportion analysis',diagnostic})
   });
   const payload=await response.json();
   if(!response.ok||payload?.success!==true)throw new Error(payload?.error||'Diagnostic log service returned HTTP '+response.status+'.');
   const comparedSamples=analysis.reduce((total,clip)=>total+clip.samples.filter(sample=>sample.sourceComparison&&sample.sourceComparison.comparedBoneCount>=8).length,0);
   this.status.textContent='Retarget analysis saved: '+payload.filename+' · '+analysis.length+' clips · '+bones.length+' bones · '+comparedSamples+' source-comparison samples · '+(comparedSamples?'exact source GLB sampled':'source bone hierarchy unavailable')+' · '+this.formatSize(payload.bytes)+'.';
   button.textContent='Analysis Saved';
  }catch(error){
   this.status.textContent='Retarget analysis failed: '+error.message;
   button.disabled=false;button.textContent='Analyze Retargeting';
  }finally{this.busyId=null;this.render();}
 }
 async deleteCandidate(asset,button){
  if(asset?.category!=='candidate'||this.busyId===asset.id)return;
  if(!window.confirm('Permanently delete candidate "'+asset.name+'" from model-candidates? This cannot be undone.'))return;
  button.disabled=true;button.textContent='Deleting…';this.busyId=asset.id;
  try{
   const filename=decodeURIComponent(new URL(asset.url,window.location.origin).pathname.split('/').pop());
   const response=await fetch('/core-game-3/candidate-delete.php',{
    method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
    body:JSON.stringify({filename})
   });
   const responseText=await response.text();let payload;
   try{payload=JSON.parse(responseText);}catch(error){throw new Error('Delete endpoint returned non-JSON content ('+response.status+').');}
   if(!response.ok||payload?.success!==true)throw new Error(payload?.error||'Delete failed ('+response.status+').');
   this.assets=this.assets.filter(item=>item.id!==asset.id);
   this.candidateReports.delete(asset.id);
   if(this.selectedObjectId===asset.id)this.selectedObjectId=null;
   this.updateFilterCounts();this.render();
   if(this.reportElement)this.reportElement.replaceChildren();
   this.status.textContent='Deleted candidate '+asset.name+'.';
   this.selectionStatus.textContent='Candidate deleted.';
  }catch(error){
   this.status.textContent='Could not delete '+asset.name+': '+error.message;
   button.disabled=false;button.textContent='Delete';
  }finally{this.busyId=null;this.render();}
 }
 async select(asset){
  this.busyId=asset.id;this.render();this.status.textContent='Loading '+asset.name+'…';
  try{
   if(asset.category==='discovery'){
    const report=await this.classifyDiscoveryAsset(asset);
    this.discoveryReports.set(asset.id,report);
    this.renderDiscoveryReport(report,asset.name);
    this.status.textContent=report.classificationLabel+' · '+report.clipCount+' clips · '+report.boneCount+' bones. '+(report.importable?'Import is available.':'Review required; automatic import is disabled.');
   }else if(asset.category==='candidate'){
    const report=await GLBInspector.inspect(asset.url,window.CORE_DIAGNOSTICS);
    this.candidateReports.set(asset.id,report);
    this.renderReport(report,asset.name);
    await this.onSelectCandidate(asset,report);
    this.selectedObjectId=asset.id;
    this.selectionStatus.textContent='Candidate preview: '+asset.name+' · not approved';
    this.status.textContent='Inspection complete. Review the report below.';
   }else if(asset.category==='avatar'){
    await this.onSelectAvatar(asset);this.selectedAvatarUrl=asset.url;
    this.selectionStatus.textContent='Current avatar: '+asset.name;
    this.status.textContent=asset.name+' loaded.';
   }else{
    await this.onSelectObject(asset);this.selectedObjectId=asset.id;
    this.selectionStatus.textContent='Inspecting object: '+asset.name;
    this.status.textContent=asset.name+' loaded.';
   }
  }catch(error){
   this.status.textContent='Could not load '+asset.name+': '+error.message;
   if(asset.category==='candidate')this.renderReport({findings:{errors:[error.message],warnings:[],information:[]}},asset.name);
  }finally{
   this.busyId=null;this.render();
  }
 }
 async classifyDiscoveryAsset(asset){
  const gltf=await new GLTFLoader().loadAsync(asset.url);
  const bones=new Set(),skinnedMeshes=[];let meshCount=0,vertexCount=0;
  gltf.scene.traverse(object=>{if(object.isMesh){meshCount++;vertexCount+=object.geometry?.getAttribute('position')?.count||0;}if(object.isSkinnedMesh){skinnedMeshes.push(object);object.skeleton?.bones.forEach(b=>bones.add(b.name));}});
  const clips=gltf.animations||[];let matchedTracks=0,totalTracks=0;
  const nodes=new Set();gltf.scene.traverse(o=>{if(o.name)nodes.add(o.name);});
  for(const clip of clips)for(const track of clip.tracks){totalTracks++;const start=track.name.lastIndexOf('['),end=track.name.indexOf(']',start);const target=start>=0&&end>start?track.name.slice(start+1,end):track.name.split('.')[0];if(nodes.has(target)||bones.has(target))matchedTracks++;}
  const hasRig=skinnedMeshes.length>0&&bones.size>=8;
  const isLibrary=clips.length>0&&hasRig&&matchedTracks>0;
  const isAnimatedModel=clips.length>0&&meshCount>0&&!hasRig;
  const classification=isLibrary?'animation_library':isAnimatedModel?'animated_object':meshCount?'object':'unknown';
  return {classification,classificationLabel:isLibrary?'Animation library candidate':isAnimatedModel?'Animated object / review':classification==='object'?'Object':'Unknown GLB',importable:false,tested:false,
   clipCount:clips.length,boneCount:bones.size,meshCount,skinnedMeshCount:skinnedMeshes.length,vertexCount,totalTracks,matchedTracks,
   clips:clips.map(c=>({name:c.name||'Unnamed',duration:Number(c.duration.toFixed(3)),tracks:c.tracks.length})),
   note:isLibrary?'Contains embedded clips and a skinned rig. Run the playback validation before importing.':
    'The file does not meet the automatic animation-library classification rules. It will not be imported as a library.'};
 }
 renderDiscoveryReport(report,name){
  if(!this.reportElement)return;this.reportElement.replaceChildren();
  this.reportElement.classList.remove('animation-validation-passed','animation-validation-failed');
  if(report.validation?.status==='passed')this.reportElement.classList.add('animation-validation-passed');
  else if(report.validation?.status==='failed')this.reportElement.classList.add('animation-validation-failed');
  const h=document.createElement('h2');h.textContent='Discovery inspection · '+name;
  const p=document.createElement('p');p.textContent=report.classificationLabel+' · '+report.clipCount+' clips · '+report.boneCount+' bones · '+report.matchedTracks+'/'+report.totalTracks+' tracks resolve to scene nodes.';
  const note=document.createElement('p');note.textContent=report.note;this.reportElement.append(h,p,note);
  if(report.validation){
   const result=document.createElement('p');result.textContent='Playback validation: '+report.validation.status.toUpperCase()+' · '+report.validation.passed_clips+'/'+report.validation.total_clips+' clips passed · '+report.validation.failed_clips+' failed.';this.reportElement.append(result);
   if(report.validation.findings?.length){const list=document.createElement('ul');for(const finding of report.validation.findings){const li=document.createElement('li');li.textContent=finding;list.append(li);}this.reportElement.append(list);}
  }
  if(report.clips.length){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Detected animation clips';details.append(summary);const list=document.createElement('ul');for(const clip of report.clips){const li=document.createElement('li');li.textContent=clip.name+' · '+clip.duration+'s · '+clip.tracks+' tracks'+(report.validation?.clip_results?.[clip.name]?' · '+report.validation.clip_results[clip.name]:'');list.append(li);}details.append(list);this.reportElement.append(details);}
 }
 async testAnimationLibrary(asset,report,button){
  if(report.classification!=='animation_library'||report.testing)return;
  report.testing=true;button.disabled=true;button.textContent='Testing…';this.discoveryReports.set(asset.id,report);this.render();
  const findings=[],clipResults={};let passed=0,failed=0;
  try{
   const gltf=await new GLTFLoader().loadAsync(asset.url);
   const clips=gltf.animations||[],nodes=new Set(),bones=[];
   gltf.scene.traverse(object=>{if(object.name)nodes.add(object.name);if(object.isBone)bones.push(object);});
   if(!clips.length)findings.push('No animation clips were found in the loaded GLB.');
   if(!bones.length)findings.push('The loaded scene contains no bones.');
   for(const clip of clips){
    const errors=[];
    if(!Number.isFinite(clip.duration)||clip.duration<=0)errors.push('invalid duration');
    if(!clip.tracks.length)errors.push('no tracks');
    for(const track of clip.tracks){
     let parsed=null,target=null;
     try{parsed=PropertyBinding.parseTrackName(track.name);target=PropertyBinding.findNode(gltf.scene,parsed.nodeName);}catch(error){}
     if(!target)errors.push('unresolved target: '+track.name);
     const times=track.times||[],values=track.values||[];
     if(!times.length||!values.length||[...times,...values].some(value=>!Number.isFinite(value)))errors.push('non-finite or empty keyframe data: '+track.name);
     for(let i=1;i<times.length;i++)if(times[i]<times[i-1]){errors.push('non-monotonic keyframe times: '+track.name);break;}
     if(times.length&&Number.isFinite(clip.duration)&&times[times.length-1]>clip.duration+0.05)errors.push('keyframes exceed clip duration: '+track.name);
    }
    if(!errors.length){
     try{
      const testScene=SkeletonUtils.clone(gltf.scene),mixer=new AnimationMixer(testScene),action=mixer.clipAction(clip.clone());
      action.play();
      const samples=[0,Math.max(0.001,clip.duration*0.25),Math.max(0.001,clip.duration*0.5),Math.max(0.001,clip.duration*0.75),clip.duration];
      for(const time of samples){
       mixer.setTime(time);
       testScene.traverse(object=>{
        if(object.isBone){
         for(const value of [...object.position.toArray(),...object.quaternion.toArray(),...object.scale.toArray()])
          if(!Number.isFinite(value))throw new Error('Animation produced a non-finite bone transform.');
        }
       });
      }
      mixer.stopAllAction();mixer.uncacheRoot(testScene);
     }catch(error){errors.push('playback test failed: '+error.message);}
    }
    if(errors.length){failed++;clipResults[clip.name||'Unnamed']='FAILED';findings.push((clip.name||'Unnamed')+': '+[...new Set(errors)].join('; '));}
    else{passed++;clipResults[clip.name||'Unnamed']='passed';}
   }
   const structuralPass=report.skinnedMeshCount>0&&report.boneCount>=8&&clips.length>0;
   const status=structuralPass&&failed===0&&passed===clips.length?'passed':'failed';
   report.tested=true;report.importable=status==='passed';
   report.validation={status,method:'Three.js GLTFLoader + PropertyBinding + AnimationMixer playback on cloned scene',total_clips:clips.length,passed_clips:passed,failed_clips:failed,clip_results:clipResults,findings};
   report.note=status==='passed'?'All embedded clips passed structural and sampled playback validation. CORE Humanoid compatibility has not been tested.':'Validation failed. This file cannot be imported as an animation library.';
   this.discoveryReports.set(asset.id,report);this.renderDiscoveryReport(report,asset.name);
   this.status.textContent=status==='passed'?'Validation passed. Import is now available.':'Validation failed. Import is disabled.';
  }catch(error){
   report.tested=true;report.importable=false;report.validation={status:'failed',method:'Three.js GLTFLoader validation',total_clips:report.clipCount,passed_clips:0,failed_clips:report.clipCount,clip_results:{},findings:['Could not complete playback validation: '+error.message]};
   report.note='Validation failed. The original discovery file has not been changed.';
   this.discoveryReports.set(asset.id,report);this.renderDiscoveryReport(report,asset.name);this.status.textContent='Validation failed: '+error.message;
  }finally{report.testing=false;this.discoveryReports.set(asset.id,report);this.render();}
 }
 async importAnimationLibrary(asset,report,button){
  if(report.importable!==true||!report.tested||report.validation?.status!=='passed')return;
  button.disabled=true;button.textContent='Importing…';
  try{
   const response=await fetch(window.CORE_CONFIG.animationImportEndpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({filename:decodeURIComponent(new URL(asset.url,window.location.origin).pathname.split('/').pop()),metadata:report})});
   const responseText=await response.text();let result;try{result=JSON.parse(responseText);}catch(parseError){const contentType=response.headers.get('content-type')||'unknown';throw new Error('Import endpoint returned non-JSON content ('+response.status+', '+contentType+'). Check that animation-library-import.php is deployed and review the server response.');}if(!response.ok||!result.success)throw new Error(result.error||'Import failed ('+response.status+').');
   this.assets=this.assets.filter(item=>item.id!==asset.id);this.discoveryReports.delete(asset.id);this.updateFilterCounts();this.render();
   this.status.textContent='Animation library imported: '+result.name+'. '+result.clip_count+' validated clips registered.'+(result.source_removed?' Discovery source removed.':' Discovery source could not be removed; it remains available.');
  }catch(error){button.disabled=false;button.textContent='Import Library';this.status.textContent='Import failed: '+error.message;}
 }
 hasValidAnimations(report){
  return Array.isArray(report.animations)&&report.animations.length>0
   &&report.animations.every(clip=>Number(clip.tracks)>0&&Number(clip.unresolved)===0);
 }
 async loadCoreAnimationClips(){
  if(this.coreAnimationClips)return this.coreAnimationClips;
  const source=this.assets.find(asset=>asset.category==='avatar'&&/core[-_ ]?humanoid/i.test(asset.name+' '+asset.url));
  if(!source)throw new Error('The approved CORE Humanoid GLB was not found in the avatar catalog.');
  const gltf=await new GLTFLoader().loadAsync(source.url);
  this.coreAnimationClips=(gltf.animations||[]).map((clip,index)=>({
   index,name:clip.name||'Animation '+(index+1),duration:Number(clip.duration.toFixed(3)),tracks:clip.tracks.length
  }));
  if(!this.coreAnimationClips.length)throw new Error('CORE Humanoid contains no embedded animation clips.');
  return this.coreAnimationClips;
 }
 async inspectRigCompatibility(candidate,sourceOverride=null){
  const source=sourceOverride||this.assets.find(asset=>asset.category==='avatar'&&/core[-_ ]?humanoid/i.test(asset.name+' '+asset.url));
  if(!source)throw new Error('Animation source is missing from the asset catalog.');
  const [sourceGltf,targetGltf]=await Promise.all([
   new GLTFLoader().loadAsync(source.url),
   new GLTFLoader().loadAsync(candidate.url)
  ]);
  const collect=root=>{
   const bones=[];
   root.traverse(object=>{
    if(!object.isBone)return;
    bones.push({name:object.name||'(unnamed)',parent:object.parent?.isBone?object.parent.name:null});
   });
   return bones;
  };
  const sourceBones=collect(sourceGltf.scene),targetBones=collect(targetGltf.scene);
  const normalize=name=>String(name||'').toLowerCase().replace(/^mixamorig[:_ -]?/,'').replace(/[^a-z0-9]/g,'');
  const sourceIndex=new Map(),targetIndex=new Map();
  for(const bone of sourceBones)if(normalize(bone.name)&&!sourceIndex.has(normalize(bone.name)))sourceIndex.set(normalize(bone.name),bone);
  for(const bone of targetBones)if(normalize(bone.name)&&!targetIndex.has(normalize(bone.name)))targetIndex.set(normalize(bone.name),bone);
  const matched=[],unmatchedTarget=[],parentMismatches=[];
  for(const bone of targetBones){
   const key=normalize(bone.name),sourceBone=sourceIndex.get(key);
   if(!sourceBone){unmatchedTarget.push(bone.name);continue;}
   matched.push({source:sourceBone.name,target:bone.name});
   const sourceParent=sourceBone.parent?normalize(sourceBone.parent):'';
   const targetParent=bone.parent?normalize(bone.parent):'';
   if(sourceParent!==targetParent)parentMismatches.push({source:sourceBone.name,sourceParent:sourceBone.parent||'(root)',target:bone.name,targetParent:bone.parent||'(root)'});
  }
  const mappedTrackCount={total:0,mapped:0};
  for(const clip of sourceGltf.animations||[])for(const track of clip.tracks){
   mappedTrackCount.total++;
   try{
    const parsed=PropertyBinding.parseTrackName(track.name);
    if(targetIndex.has(normalize(parsed.nodeName)))mappedTrackCount.mapped++;
   }catch(error){}
  }
  const targetCoverage=targetBones.length?matched.length/targetBones.length:0;
  const trackCoverage=mappedTrackCount.total?mappedTrackCount.mapped/mappedTrackCount.total:0;
  const compatible=targetBones.length>=8&&matched.length>=8&&targetCoverage>=0.65
   &&mappedTrackCount.total>0&&trackCoverage>=0.8
   &&parentMismatches.length/Math.max(1,matched.length)<=0.35;
  return {
   sourceCount:sourceBones.length,targetCount:targetBones.length,matched,unmatchedTarget,parentMismatches,
   targetCoverage,trackCoverage,totalTracks:mappedTrackCount.total,mappedTracks:mappedTrackCount.mapped,
   compatible,sourceGltf
  };
 }
 async findCompatibleAnimationLibrary(candidate){
  const libraries=this.assets.filter(asset=>asset.category==='animation_library');
  const results=[];
  for(const library of libraries){
   try{
    const result=await this.inspectRigCompatibility(candidate,library);
    const summary={asset:library,compatible:result.compatible,matched:result.matched.length,targetCount:result.targetCount,
     targetCoverage:result.targetCoverage,trackCoverage:result.trackCoverage,totalTracks:result.totalTracks,
     mappedTracks:result.mappedTracks,parentMismatches:result.parentMismatches.length};
    results.push(summary);
    this.animationLibraryCompatibility.set(library.id,summary);
    if(result.compatible){
     const clips=(result.sourceGltf.animations||[]).map((clip,index)=>({
      index,name:clip.name||'Animation '+(index+1),duration:Number(clip.duration.toFixed(3)),tracks:clip.tracks.length
     }));
     if(clips.length)return {selected:{...summary,clips},results};
    }
   }catch(error){
    results.push({asset:library,compatible:false,error:error.message});
   }
  }
  return {selected:null,results};
 }
 async loadProcessingPreflight(){
  const endpoint=new URL('/core-game-3/avatar-processing.php',window.location.origin);
  const response=await fetch(endpoint,{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw new Error('Processing preflight request failed ('+response.status+').');
  const payload=await response.json();
  if(!payload||typeof payload.can_process!=='boolean'||!Array.isArray(payload.blockers))
   throw new Error('Processing preflight returned an invalid response.');
  return payload;
 }
 async openAnimationModal(asset,report){
  this.animationModal?.remove();
  const backdrop=document.createElement('div');backdrop.className='candidate-animation-backdrop';
  const dialog=document.createElement('section');dialog.className='candidate-animation-modal';
  dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-labelledby','candidate-animation-title');
  const title=document.createElement('h2');title.id='candidate-animation-title';title.textContent='Prepare animations · '+asset.name;
  const intro=document.createElement('p');
  intro.textContent='CORE checks imported animation libraries first and uses CORE Humanoid only when no library passes the candidate-rig compatibility checks.';
  const source=document.createElement('div');source.className='candidate-animation-source';source.textContent='Source: checking imported animation libraries…';
  const toolbar=document.createElement('div');toolbar.className='candidate-animation-toolbar';
  const selectionCount=document.createElement('span');selectionCount.className='candidate-animation-selection-count';selectionCount.textContent='Loading animation list…';
  const selectAll=document.createElement('button');selectAll.type='button';selectAll.textContent='Select All';
  const selectNone=document.createElement('button');selectNone.type='button';selectNone.textContent='Deselect All';
  const choices=document.createElement('div');choices.className='candidate-animation-choices';
  const clipDetails=document.createElement('details');clipDetails.className='candidate-animation-list';
  const clipSummary=document.createElement('summary');clipSummary.textContent='Animation list · loading…';
  clipDetails.append(clipSummary,toolbar,choices);
  clipDetails.addEventListener('toggle',()=>{clipSummary.textContent='Animation list · '+choices.querySelectorAll('input[type="checkbox"]:checked').length+'/'+choices.querySelectorAll('input[type="checkbox"]').length+' selected · '+(clipDetails.open?'click to collapse':'click to expand');});
  const rigPanel=document.createElement('div');rigPanel.className='candidate-animation-rig-report';
  rigPanel.textContent='Evaluating animation-library skeletons against this candidate…';
  let prepareState=()=>{};
  const updateSelection=()=>{
   const inputs=[...choices.querySelectorAll('input[type="checkbox"]')];
   const selected=inputs.filter(input=>input.checked).length;
   selectionCount.textContent=selected+' of '+inputs.length+' animations selected';
   clipSummary.textContent='Animation list · '+selected+'/'+inputs.length+' selected · '+(clipDetails.open?'click to collapse':'click to expand');
   prepareState();
  };
  selectAll.addEventListener('click',()=>{choices.querySelectorAll('input[type="checkbox"]').forEach(input=>input.checked=true);updateSelection();});
  selectNone.addEventListener('click',()=>{choices.querySelectorAll('input[type="checkbox"]').forEach(input=>input.checked=false);updateSelection();});
  choices.addEventListener('change',updateSelection);
  toolbar.append(selectionCount,selectAll,selectNone);
  const note=document.createElement('p');note.className='candidate-animation-note';
  note.textContent='Checking server-side processing prerequisites…';
  const footer=document.createElement('div');footer.className='candidate-animation-footer';
  const prepare=document.createElement('button');prepare.type='button';prepare.className='candidate-animation-prepare';prepare.textContent='Prepare Selected Animations';prepare.disabled=true;
  prepare.title='Waiting for animation compatibility and server checks.';
  let selectedSource=null,clipsReady=false,serverReady=false,isPreparing=false;
  prepareState=()=>{
   const hasSelection=[...choices.querySelectorAll('input[type="checkbox"]')].some(input=>input.checked);
   prepare.disabled=!(clipsReady&&serverReady&&hasSelection&&!isPreparing);
   prepare.title=prepare.disabled?'Select at least one clip and wait for all checks to pass.':'Retarget and export the selected clips into a separate candidate GLB.';
  };
  prepare.addEventListener('click',async()=>{
   if(prepare.disabled||!selectedSource)return;
   const clipIndexes=[...choices.querySelectorAll('input[type="checkbox"]:checked')].map(input=>Number(input.value));
   isPreparing=true;prepareState();close.disabled=true;
   try{
    const result=await this.animationProcessor.process({candidate:asset,source:selectedSource,coreHumanoidReference:this.assets.find(item=>item.category==='avatar'&&/core[-_ ]?humanoid/i.test(item.name+' '+item.url)),clipIndexes,onProgress:message=>{note.textContent=message;}});
    note.classList.add('candidate-animation-note-success');note.textContent='Processed candidate saved: '+result.filename+' · '+result.clipCount+' animations · '+result.matchedBones+'/'+result.boneCount+' animation bones mapped · CORE rest rig '+Math.round(result.coreCompatibility.orientationCoverage*100)+'% aligned · bind-pose preservation verified across '+result.adaptation.preservation.vertexCount.toLocaleString()+' vertices (max drift '+result.adaptation.preservation.maxDeviation+') · '+this.formatSize(result.bytes)+'. Original candidate was not changed.';
    source.textContent='Processed output: '+result.url;
    await this.load();
   }catch(error){
    note.classList.remove('candidate-animation-note-success');note.textContent='Processing failed: '+error.message;
   if(error.coreDiagnostic){
    try{
     const response=await fetch('/core-game-3/avatar-bind-diagnostic.php',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({candidate:asset.name,error:error.message,diagnostic:error.coreDiagnostic})
     });
     const payload=await response.json();
     if(!response.ok||payload?.success!==true)throw new Error(payload?.error||'Log service returned HTTP '+response.status+'.');
     note.textContent='Processing failed: '+error.message+' Diagnostic log saved: '+payload.filename+' ('+payload.bone_count+' bones, '+this.formatSize(payload.bytes)+'). Server location: '+payload.storage+'.';
     this.status.textContent='CORE Humanoid bind diagnostic saved to the private server log directory.';
    }catch(logError){
     note.textContent='Processing failed: '+error.message+' Diagnostic log could not be saved: '+logError.message;
    }
   }
   }finally{
    isPreparing=false;close.disabled=false;prepareState();
   }
  });
  const close=document.createElement('button');close.type='button';close.className='candidate-animation-close';close.textContent='Close';
  close.addEventListener('click',()=>{backdrop.remove();if(this.animationModal===backdrop)this.animationModal=null;});
  backdrop.addEventListener('click',event=>{if(event.target===backdrop)close.click();});
  footer.append(prepare,close);dialog.append(title,intro,source,clipDetails,rigPanel,note,footer);backdrop.append(dialog);
  document.body.append(backdrop);this.animationModal=backdrop;close.focus();
  const clipTask=(async()=>{
   let chosen=null;
   const libraryCheck=await this.findCompatibleAnimationLibrary(asset);
   if(this.animationModal!==backdrop)return;
   if(libraryCheck.selected){
    chosen=libraryCheck.selected;
    source.textContent='Source: animation library · '+chosen.asset.name+' · '+chosen.clips.length+' clips · '+chosen.matched+'/'+chosen.targetCount+' candidate bones mapped';
    note.textContent='A compatible imported animation library was found. CORE Humanoid fallback was not needed.';
   }else{
    const clips=await this.loadCoreAnimationClips();
    if(this.animationModal!==backdrop)return;
    chosen={asset:this.assets.find(item=>item.category==='avatar'&&/core[-_ ]?humanoid/i.test(item.name+' '+item.url)),clips,fallback:true};
    source.textContent='Source: CORE Humanoid fallback · '+clips.length+' clips · no imported library passed compatibility checks';
    note.textContent='No imported animation library was compatible with this candidate. Showing CORE Humanoid animations as the fallback.';
   }
   choices.replaceChildren();
   for(const clip of chosen.clips){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.value=String(clip.index);input.checked=true;
    input.dataset.sourceId=chosen.asset?.id||'core-humanoid';
    const text=document.createElement('span');text.textContent=clip.name;
    const meta=document.createElement('small');meta.textContent=clip.duration+'s · '+clip.tracks+' tracks';
    label.append(input,text,meta);choices.append(label);
   }
   selectedSource=chosen.asset;clipsReady=true;updateSelection();
   rigPanel.replaceChildren();
   const heading=document.createElement('strong');
   heading.textContent=chosen.fallback?'Library compatibility · no match':'Library compatibility · '+chosen.asset.name+' PASSED';
   const detail=document.createElement('p');
   detail.textContent=chosen.fallback
    ?libraryCheck.results.length+' imported libraries checked; none met the rig-name, mapped-track and hierarchy thresholds.'
    :'Mapped '+chosen.mappedTracks+'/'+chosen.totalTracks+' animation tracks ('+Math.round(chosen.trackCoverage*100)+'%); '+chosen.matched+'/'+chosen.targetCount+' candidate bones matched ('+Math.round(chosen.targetCoverage*100)+'%).';
   rigPanel.append(heading,detail);
   if(libraryCheck.results.length){
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='Imported libraries checked ('+libraryCheck.results.length+')';
    const list=document.createElement('ul');
    for(const item of libraryCheck.results){
     const li=document.createElement('li');
     li.textContent=item.asset.name+': '+(item.compatible?'compatible':'not compatible')+
      (item.error?' · '+item.error:' · '+item.mappedTracks+'/'+item.totalTracks+' tracks mapped · '+item.matched+'/'+item.targetCount+' bones matched');
     list.append(li);
    }
    details.append(summary,list);rigPanel.append(details);
   }
  })().catch(error=>{
   if(this.animationModal!==backdrop)return;
   clipsReady=false;selectedSource=null;
   source.textContent='Animation source selection failed.';
   note.textContent=error.message+' No files have been modified.';
   prepareState();
  });
  const preflightTask=this.loadProcessingPreflight().then(preflight=>{
   if(this.animationModal!==backdrop)return;
   this.processingPreflight=preflight;
   serverReady=preflight.can_process===true;
   note.textContent=preflight.blockers.join(' ')||(serverReady?'Server checks passed. Select animations and prepare a separate processed candidate.':'Server is not ready to save processed candidates.');
   prepareState();
  }).catch(error=>{
   if(this.animationModal!==backdrop)return;
   serverReady=false;
   note.textContent='Server processing checks could not be read: '+error.message+' Animation clips can still be reviewed; no files have been modified.';
   prepareState();
  });
  await Promise.allSettled([clipTask,preflightTask]);
 }
 renderReport(report,name){
  if(!this.reportElement)return;
  this.reportElement.replaceChildren();
  const title=document.createElement('h2');title.textContent='Candidate diagnostics · '+name;this.reportElement.append(title);
  const summary=document.createElement('p');
  summary.textContent='Avatar: '+(report.compatibility?.avatar||'unknown')+' · Object: '+(report.compatibility?.object||'unknown')
   +' · Equipment: '+(report.compatibility?.equipment||'unknown');
  this.reportElement.append(summary);
  for(const [key,label] of [['errors','Errors'],['warnings','Warnings'],['information','Information']]){
   const items=report.findings?.[key]||[];
   const heading=document.createElement('h3');heading.textContent=label+' ('+items.length+')';this.reportElement.append(heading);
   const list=document.createElement('ul');
   for(const item of items){const li=document.createElement('li');li.textContent=item;list.append(li);}
   if(!items.length){const li=document.createElement('li');li.textContent='None';list.append(li);}
   this.reportElement.append(list);
  }
  if(report.boneNames){
   const details=document.createElement('details'),summary=document.createElement('summary');
   summary.textContent='Technical details';details.append(summary);
   const pre=document.createElement('pre');pre.textContent=JSON.stringify({
    meshes:report.meshCount,vertices:report.vertexCount,skinnedMeshes:report.skinnedMeshCount,
    skeletons:report.skeletonCount,skeletonHierarchy:report.skeletons,bones:report.boneNames,recognizedRegions:report.regions,
    skinWeights:report.skinWeights,animations:report.animations,materials:report.materialCount,
    textures:report.textureCount,dimensions:report.dimensions
   },null,2);details.append(pre);this.reportElement.append(details);
  }
 }
 formatSize(bytes){if(!Number.isFinite(Number(bytes)))return 'GLB';const value=Number(bytes);
  return value<1048576?Math.max(1,Math.round(value/1024))+' KB':(value/1048576).toFixed(1)+' MB';}
 dispose(){this.search.removeEventListener('input',this.onSearch);this.filters.removeEventListener('click',this.onFilter);}
}
