import { GameRuntime } from './core/GameRuntime.js';
import { Diagnostics } from './core/Diagnostics.js';
const diagnostics = new Diagnostics(window.CORE_CONFIG.diagnosticsEndpoint);
const runtime = new GameRuntime({
 viewport: document.getElementById('game-viewport'), status: document.getElementById('runtime-status'),
 loadingPanel: document.getElementById('loading-panel'), errorPanel: document.getElementById('runtime-error'),
 config: window.CORE_CONFIG, diagnostics
});
diagnostics.installGlobalHandlers();
runtime.start().catch((error) => { diagnostics.record('runtime_startup_error', {message:error.message}); runtime.showFailure(error); });
window.addEventListener('pagehide', () => {
 runtime.dispose(); diagnostics.record('runtime_pagehide'); diagnostics.flush();
}, {once:true});
