import { validateWorldContract } from './EnvironmentWorldContract.js';
const byId = (id) => document.getElementById(id);
const status = byId('world-status');
const engine = byId('engine-readout');
const errorPanel = byId('environment-error');
const resolveButton = byId('resolve-world');
function setText(id, value) { const node = byId(id); if (node) node.textContent = value == null || value === '' ? '—' : String(value); }
function showError(error) {
  const message = error instanceof Error ? error.message : String(error);
  status.textContent = 'CORE WORLD RESOLUTION FAILED';
  engine.textContent = 'RENDERER: NOT INITIALIZED';
  errorPanel.hidden = false;
  errorPanel.textContent = message;
  console.error('CORE planetary prototype data resolution failed', error);
}
async function resolveWorldData() {
  const params = new URLSearchParams({seed:byId('world-seed').value.trim(),system:byId('system-number').value,world:byId('world-slot').value});
  const testUwp = byId('test-uwp').value.trim().toUpperCase();
  if (testUwp) params.set('uwp', testUwp);
  const endpoint = new URL('/core-game-3/environment-world.php?' + params.toString(), window.location.origin);
  const response = await fetch(endpoint,{headers:{Accept:'application/json'},cache:'no-store'});
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error('CORE world endpoint returned non-JSON (HTTP ' + response.status + ').'); }
  if (!response.ok) throw new Error(data.error || 'CORE world resolution failed (HTTP ' + response.status + ').');
  return validateWorldContract(data);
}
function displayWorld(data) {
  const world=data.world||{}, geography=data.geography||{}, terrain=data.terrain||{}, parameters=terrain.generator?.parameters||{};
  const cells=geography.cells||geography.hexes||{};
  const cellCount=Array.isArray(cells)?cells.length:Object.keys(cells).length;
  const radiusKm=Number(geography.planet?.radius_km??terrain.world?.radius_km??world.physical?.radius_km);
  setText('world-identity','WORLD: '+(world.name||world.id||'RESOLVED'));
  setText('world-profile','UWP: '+(world.uwp||'—')+' · TYPE: '+(world.type||'—'));
  setText('summary-name',world.name);setText('summary-id',world.id);setText('summary-seed',world.seed);
  setText('summary-radius',Number.isFinite(radiusKm)?radiusKm.toLocaleString()+' km':'—');
  setText('summary-geography',cellCount);setText('summary-terrain',parameters.algorithm||terrain.generator?.model||'—');
  setText('summary-fingerprint',data.environment_contract?.fingerprint?.slice(0,20)||'—');
  status.textContent='CORE WORLD DATA READY';
  engine.textContent='RENDERER: CLEARED · CESIUM FOUNDATION NEXT';
  byId('renderer-status').textContent='World data resolved and contract-validated. No Three.js terrain, water, camera, atmosphere, or scene code is running.';
  errorPanel.hidden=true;
  window.CORE_PLANETARY_PROTOTYPE={worldData:data,getStatus:()=>({renderer:'not-initialized',worldId:data.world?.id??null,contractFingerprint:data.environment_contract?.fingerprint??null,geographyCells:cellCount}),resolveWorld:async()=>{const next=await resolveWorldData();displayWorld(next);return next;}};
}
async function initialize() {
  try { localStorage.removeItem('core.environment.dev.chunk-cache.enabled'); } catch {}
  if ('indexedDB' in window) { try { indexedDB.deleteDatabase('core-environment-development-cache'); } catch {} }
  resolveButton?.addEventListener('click',async()=>{resolveButton.disabled=true;status.textContent='RESOLVING CANONICAL CORE WORLD DATA';try{displayWorld(await resolveWorldData());}catch(error){showError(error);}finally{resolveButton.disabled=false;}});
  try { status.textContent='RESOLVING CANONICAL CORE WORLD DATA';displayWorld(await resolveWorldData()); } catch(error) { showError(error); }
}
initialize();
