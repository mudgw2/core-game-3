export class AssetBrowser {
 constructor({endpoint,list,status,search,filters,selectionStatus,onSelectAvatar,onSelectObject,defaultAvatar}){
  Object.assign(this,{endpoint,list,status,search,filters,selectionStatus,onSelectAvatar,onSelectObject,defaultAvatar});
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
    &&typeof asset.name==='string'&&['avatar','object','equipment'].includes(asset.category));
   this.status.textContent=this.assets.length+' GLB model'+(this.assets.length===1?'':'s')+' available.';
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
 render(){
  const query=this.search.value.trim().toLowerCase();
  const filtered=this.assets.filter(asset=>asset.category===this.category
   &&(!query||asset.name.toLowerCase().includes(query)||asset.source.toLowerCase().includes(query)));
  this.list.replaceChildren();
  if(!filtered.length){
   const empty=document.createElement('p');empty.className='asset-empty';
   empty.textContent=query?'No models match this search.':'No models in this category yet. Add GLB files to the matching CORE 3 model folder, then refresh.';
   this.list.append(empty);return;
  }
  for(const asset of filtered){
   const button=document.createElement('button');button.type='button';button.className='asset-item';
   const selected=asset.category==='avatar'?asset.url===this.selectedAvatarUrl:asset.id===this.selectedObjectId;
   button.classList.toggle('selected',selected);button.disabled=this.busyId===asset.id;
   const icon=document.createElement('span');icon.className='asset-item-icon';icon.textContent=asset.category==='avatar'?'AV':asset.category==='equipment'?'EQ':'OB';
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
   if(asset.category==='avatar'){
    await this.onSelectAvatar(asset);this.selectedAvatarUrl=asset.url;
    this.selectionStatus.textContent='Current avatar: '+asset.name;
   }else{
    await this.onSelectObject(asset);this.selectedObjectId=asset.id;
    this.selectionStatus.textContent='Inspecting object: '+asset.name;
   }
   this.status.textContent=asset.name+' loaded.';
  }catch(error){
   this.status.textContent='Could not load '+asset.name+': '+error.message;
  }finally{
   this.busyId=null;this.render();
  }
 }
 formatSize(bytes){
  if(!Number.isFinite(Number(bytes)))return 'GLB';
  const value=Number(bytes);return value<1048576?Math.max(1,Math.round(value/1024))+' KB':(value/1048576).toFixed(1)+' MB';
 }
 dispose(){
  this.search.removeEventListener('input',this.onSearch);this.filters.removeEventListener('click',this.onFilter);
 }
}
