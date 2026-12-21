import {GLBInspector} from './GLBInspector.js';

const APPROVED_AVATAR_PREFIX = '/core-game-3/public/assets/models/avatars/';

export class AssetBrowser {
 constructor({endpoint,list,status,search,filters,selectionStatus,reportElement,onSelectAvatar,onSelectObject,onSelectCandidate,defaultAvatar}){
  Object.assign(this,{endpoint,list,status,search,filters,selectionStatus,reportElement,onSelectAvatar,onSelectObject,onSelectCandidate,defaultAvatar});
  this.assets=[];this.category='avatar';this.selectedAvatarUrl=defaultAvatar;this.selectedObjectId=null;this.busyId=null;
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
    &&typeof asset.name==='string'&&['avatar','object','equipment','candidate'].includes(asset.category)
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
  const labels={avatar:'Avatars',object:'Objects',equipment:'Equipment',candidate:'Candidates'};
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
   empty.textContent=query?'No models match this search.':this.category==='candidate'
    ?'No candidates yet. Copy .glb files into public/assets/model-candidates/ and refresh.'
    :'No approved models in this category. Add approved GLB files to the matching CORE 3 model folder, then refresh.';
   this.list.append(empty);return;
  }
  for(const asset of filtered){
   const button=document.createElement('button');button.type='button';button.className='asset-item';
   const selected=asset.category==='avatar'?asset.url===this.selectedAvatarUrl:asset.id===this.selectedObjectId;
   button.classList.toggle('selected',selected);button.disabled=this.busyId===asset.id;
   const icon=document.createElement('span');icon.className='asset-item-icon';icon.textContent=asset.category==='avatar'?'AV':asset.category==='equipment'?'EQ':asset.category==='candidate'?'TEST':'OB';
   const copy=document.createElement('span');copy.className='asset-item-copy';
   const name=document.createElement('span');name.className='asset-item-name';name.textContent=asset.name;
   const source=document.createElement('span');source.className='asset-item-source';source.textContent=asset.source+' · '+this.formatSize(asset.size_bytes);
   copy.append(name,source);button.append(icon,copy);
   button.addEventListener('click',()=>this.select(asset));
   this.list.append(button);
  }
 }
 async select(asset){
  this.busyId=asset.id;this.render();this.status.textContent='Loading '+asset.name+'…';
  try{
   if(asset.category==='candidate'){
    const report=await GLBInspector.inspect(asset.url,window.CORE_DIAGNOSTICS);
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
