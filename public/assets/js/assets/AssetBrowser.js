import {GLBInspector} from './GLBInspector.js';

const APPROVED_AVATAR_PREFIX = '/core-game-3/public/assets/models/avatars/';

export class AssetBrowser {
 constructor({endpoint,list,status,search,filters,selectionStatus,reportElement,onSelectAvatar,onSelectObject,onSelectCandidate,defaultAvatar}){
  Object.assign(this,{endpoint,list,status,search,filters,selectionStatus,reportElement,onSelectAvatar,onSelectObject,onSelectCandidate,defaultAvatar});
  this.assets=[];this.category='avatar';this.selectedAvatarUrl=defaultAvatar;this.selectedObjectId=null;this.busyId=null;this.candidateReports=new Map();this.animationModal=null;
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
   if(asset.category==='candidate'){
    const report=this.candidateReports.get(asset.id);
    if(report&&!this.hasValidAnimations(report)){
     const action=document.createElement('span');action.setAttribute('role','button');action.setAttribute('tabindex','0');
     action.className='candidate-animation-action';action.textContent='+ Animations';
     action.setAttribute('aria-label','Prepare animations for '+asset.name);
     const open=event=>{event.stopPropagation();this.openAnimationModal(asset,report);};
     action.addEventListener('click',open);
     action.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open(event);}});
     button.append(action);
    }
   }
   this.list.append(button);
  }
 }
 async select(asset){
  this.busyId=asset.id;this.render();this.status.textContent='Loading '+asset.name+'…';
  try{
   if(asset.category==='candidate'){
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
 hasValidAnimations(report){
  return Array.isArray(report.animations)&&report.animations.length>0
   &&report.animations.every(clip=>Number(clip.tracks)>0&&Number(clip.unresolved)===0);
 }
 openAnimationModal(asset,report){
  this.animationModal?.remove();
  const backdrop=document.createElement('div');backdrop.className='candidate-animation-backdrop';
  const dialog=document.createElement('section');dialog.className='candidate-animation-modal';
  dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-labelledby','candidate-animation-title');
  const title=document.createElement('h2');title.id='candidate-animation-title';
  title.textContent='Prepare animations · '+asset.name;
  const intro=document.createElement('p');
  intro.textContent='This candidate has no valid embedded animation clips. CORE Humanoid is the required animation and rig standard.';
  const source=document.createElement('div');source.className='candidate-animation-source';
  source.textContent='Source: approved CORE Humanoid avatar';
  const choices=document.createElement('div');choices.className='candidate-animation-choices';
  for(const name of ['Idle','Walk','Run','Jump','Attack','Damage','Death']){
   const label=document.createElement('label'),input=document.createElement('input');
   input.type='checkbox';input.value=name.toLowerCase();input.checked=['Idle','Walk','Run'].includes(name);
   const text=document.createElement('span');text.textContent=name;label.append(input,text);choices.append(label);
  }
  const note=document.createElement('p');note.className='candidate-animation-note';
  note.textContent='Blender retargeting and export are not connected yet. This step does not modify either GLB. The next patch will add the processing backend.';
  const footer=document.createElement('div');footer.className='candidate-animation-footer';
  const close=document.createElement('button');close.type='button';close.className='candidate-animation-close';close.textContent='Close';
  close.addEventListener('click',()=>{backdrop.remove();this.animationModal=null;});
  backdrop.addEventListener('click',event=>{if(event.target===backdrop)close.click();});
  footer.append(close);dialog.append(title,intro,source,choices,note,footer);backdrop.append(dialog);
  document.body.append(backdrop);this.animationModal=backdrop;close.focus();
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
