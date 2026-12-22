import { GameRuntime } from './core/GameRuntime.js';
import { Diagnostics } from './core/Diagnostics.js';
import { AssetBrowser } from './assets/AssetBrowser.js?v=20261222-22';

const diagnostics = new Diagnostics(window.CORE_CONFIG.diagnosticsEndpoint);
window.CORE_DIAGNOSTICS=diagnostics;
const runtime = new GameRuntime({
 viewport: document.getElementById('game-viewport'), status: document.getElementById('runtime-status'),
 loadingPanel: document.getElementById('loading-panel'), errorPanel: document.getElementById('runtime-error'),
 config: window.CORE_CONFIG, diagnostics
});
diagnostics.installGlobalHandlers();
let assetBrowser=null;
runtime.start().then(()=>{
 assetBrowser=new AssetBrowser({
  endpoint:window.CORE_CONFIG.assetCatalogEndpoint,
  list:document.getElementById('asset-list'),
  status:document.getElementById('asset-library-status'),
  search:document.getElementById('asset-search'),
  filters:document.getElementById('asset-filters'),
  selectionStatus:document.getElementById('asset-selection-status'),
  reportElement:document.getElementById('candidate-report'),
  defaultAvatar:window.CORE_CONFIG.avatarAsset,
  onSelectAvatar:asset=>runtime.selectAvatar(asset),
  onSelectObject:asset=>runtime.selectObject(asset),
  onSelectCandidate:(asset,report)=>report.compatibility?.avatar==='candidate'
   ?runtime.selectAvatar(asset):runtime.selectObject(asset)
 });
 return assetBrowser.load();
}).catch(error=>{
 diagnostics.record('runtime_startup_error',{message:error.message});runtime.showFailure(error);
});
window.addEventListener('pagehide',()=>{
 assetBrowser?.dispose();runtime.dispose();diagnostics.record('runtime_pagehide');diagnostics.flush();
},{once:true});
