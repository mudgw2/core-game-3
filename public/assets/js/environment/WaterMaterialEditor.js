const DEFAULTS = {
  shallowColor: '#06add1', deepColor: '#04203d', shallowTint: '#04c7e0',
  shallowTintStrength: 0.62, shallowTintDepthEnd: 3, depthColorStart: 0, depthColorEnd: 35,
  opacityShallow: 0.62, opacityDeep: 0.86, opacityDepthStart: 0.25, opacityDepthEnd: 6,
  reflectionStrength: 0.65, reflectionDepthStart: 3, reflectionDepthEnd: 14,
  waveDistanceStart: 1400, waveDistanceEnd: 4200,
  waveFrequency1: 0.055, waveFrequency2: 0.039, waveFrequency3: 0.022,
  waveSpeed1: 0.82, waveSpeed2: -0.61, waveSpeed3: 0.43,
  waveAmplitude1: 0.62, waveAmplitude2: 0.38, waveAmplitude3: 0.22,
  foamOpacity: 0.95, foamEdgeStart: 0.08, foamEdgeEnd: 0.65
};

const RANGES = [
  ['shallowTintStrength','Shallow tint strength',0,1,0.01],
  ['shallowTintDepthEnd','Shore tint depth',0.25,12,0.25],
  ['depthColorEnd','Depth transition distance',2,100,1],
  ['opacityShallow','Shallow opacity',0.05,1,0.01],
  ['opacityDeep','Deep opacity',0.05,1,0.01],
  ['opacityDepthEnd','Shallow-to-deep opacity transition',1,60,0.5],
  ['reflectionStrength','Reflection strength',0,1,0.01],
  ['reflectionDepthEnd','Reflection depth distance',1,50,0.5],
  ['waveDistanceEnd','Wave fade distance',500,10000,50],
  ['waveFrequency1','Wave frequency 1',0.001,0.15,0.001],
  ['waveFrequency2','Wave frequency 2',0.001,0.15,0.001],
  ['waveFrequency3','Wave frequency 3',0.001,0.15,0.001],
  ['waveSpeed1','Wave speed 1',-2,2,0.01],
  ['waveSpeed2','Wave speed 2',-2,2,0.01],
  ['waveSpeed3','Wave speed 3',-2,2,0.01],
  ['waveAmplitude1','Wave amplitude 1',0,2,0.01],
  ['waveAmplitude2','Wave amplitude 2',0,2,0.01],
  ['waveAmplitude3','Wave amplitude 3',0,2,0.01],
  ['foamOpacity','Foam opacity',0,1,0.01],
  ['foamEdgeStart','Foam edge start',0,2,0.01],
  ['foamEdgeEnd','Foam edge width',0.05,3,0.01]
];

const UNIFORMS = {
  shallowColor:'uShallowColor', deepColor:'uDeepColor', shallowTint:'uShallowTint',
  shallowTintStrength:'uShallowTintStrength', shallowTintDepthEnd:'uShallowTintDepthEnd', depthColorStart:'uDepthColorStart',
  depthColorEnd:'uDepthColorEnd', opacityShallow:'uOpacityShallow', opacityDeep:'uOpacityDeep',
  opacityDepthStart:'uOpacityDepthStart', opacityDepthEnd:'uOpacityDepthEnd',
  reflectionStrength:'uReflectionStrength', reflectionDepthStart:'uReflectionDepthStart',
  reflectionDepthEnd:'uReflectionDepthEnd', waveDistanceStart:'uWaveDistanceStart',
  waveDistanceEnd:'uWaveDistanceEnd', waveFrequency1:'uWaveFrequency1',
  waveFrequency2:'uWaveFrequency2', waveFrequency3:'uWaveFrequency3',
  waveSpeed1:'uWaveSpeed1', waveSpeed2:'uWaveSpeed2', waveSpeed3:'uWaveSpeed3',
  waveAmplitude1:'uWaveAmplitude1', waveAmplitude2:'uWaveAmplitude2',
  waveAmplitude3:'uWaveAmplitude3', foamOpacity:'uFoamOpacity',
  foamEdgeStart:'uFoamEdgeStart', foamEdgeEnd:'uFoamEdgeEnd'
};

const PRESETS = {
  tropical: { shallowColor:'#08c8d5', deepColor:'#063b68', shallowTint:'#22e3dc', shallowTintStrength:0.72, depthColorEnd:48, opacityShallow:0.48, opacityDeep:0.82, reflectionStrength:0.42, waveAmplitude1:0.42, waveAmplitude2:0.24, waveAmplitude3:0.12, foamOpacity:0.82, foamEdgeStart:0.05, foamEdgeEnd:0.42 },
  temperate: { shallowColor:'#06add1', deepColor:'#04203d', shallowTint:'#04c7e0', shallowTintStrength:0.62, depthColorEnd:35, opacityShallow:0.62, opacityDeep:0.86, reflectionStrength:0.65, waveAmplitude1:0.62, waveAmplitude2:0.38, waveAmplitude3:0.22, foamOpacity:0.95, foamEdgeStart:0.08, foamEdgeEnd:0.65 },
  arctic: { shallowColor:'#8bcbd4', deepColor:'#183e59', shallowTint:'#b5e8e9', shallowTintStrength:0.38, depthColorEnd:26, opacityShallow:0.72, opacityDeep:0.9, reflectionStrength:0.82, waveAmplitude1:0.8, waveAmplitude2:0.48, waveAmplitude3:0.3, foamOpacity:1, foamEdgeStart:0.12, foamEdgeEnd:0.85 },
  deepOcean: { shallowColor:'#087e9c', deepColor:'#010b22', shallowTint:'#078ba5', shallowTintStrength:0.25, depthColorEnd:22, opacityShallow:0.72, opacityDeep:0.96, reflectionStrength:0.78, waveAmplitude1:0.75, waveAmplitude2:0.5, waveAmplitude3:0.32, foamOpacity:0.7, foamEdgeStart:0.04, foamEdgeEnd:0.35 }
};

export class WaterMaterialEditor {
  constructor({ root, runtime, initialConfig }) {
    this.root = root;
    this.runtime = runtime;
    this.defaults = { ...DEFAULTS, ...initialConfig };
    this.config = { ...this.defaults };
    this.selectedPreset = '';
    this.csrfToken = null;
    this.serverAuthenticated = false;
    if (!root) return;
    this.root.addEventListener('input', event => {
      const input = event.target;
      const key = input?.dataset?.waterKey;
      if (!key || !(key in this.config)) return;
      this.markCustom();
      this.config[key] = input.type === 'color' ? input.value : Number(input.value);
      const output = this.root.querySelector('[data-output-for="' + key + '"]');
      if (output) output.textContent = this.format(this.config[key]);
      const applied = this.apply();
      this.status.textContent = applied
        ? 'Live preview updated · ' + key
        : 'Control changed, but the water shader is not connected to the editor.';
    });
    this.render();
    const applied = this.apply();
    this.status.textContent = applied
      ? 'Live preview connected · changes apply immediately.'
      : 'Editor loaded, but the water shader connection is missing.';
  }

  get material() { return this.runtime?.terrain?.waterMaterial || null; }

  apply() {
    const uniforms = this.material?.uniforms;
    if (!uniforms) return false;
    for (const [key, uniformName] of Object.entries(UNIFORMS)) {
      const uniform = uniforms[uniformName];
      if (!uniform) continue;
      const value = this.config[key];
      if (key.endsWith('Color') || key === 'shallowTint') uniform.value.set(value);
      else uniform.value = value;
    }
    return true;
  }

  markCustom() {
    this.selectedPreset = '';
    const selector = this.root.querySelector('.water-preset-select');
    if (selector) selector.value = '';
  }

  render() {
    this.root.innerHTML = '';
    const presetLabel = document.createElement('label');
    presetLabel.textContent = 'Starting preset';
    const preset = document.createElement('select');
    preset.className = 'water-preset-select';
    preset.innerHTML = '<option value="">Custom</option><option value="tropical">Tropical</option><option value="temperate">Temperate</option><option value="arctic">Arctic</option><option value="deepOcean">Deep ocean</option>';
    preset.value = this.selectedPreset;
    preset.addEventListener('change', () => {
      this.selectedPreset = preset.value;
      if (preset.value) this.setValues({ ...this.defaults, ...PRESETS[preset.value] });
    });
    presetLabel.append(preset);
    this.root.append(presetLabel);

    const colors = document.createElement('div');
    colors.className = 'water-color-grid';
    for (const [key, label] of [['shallowColor','Shallow water'],['deepColor','Deep water'],['shallowTint','Shallow tint']]) {
      const wrap = document.createElement('label');
      wrap.textContent = label;
      const input = document.createElement('input');
      input.type = 'color'; input.value = this.config[key]; input.dataset.waterKey = key;
      wrap.append(input); colors.append(wrap);
    }
    this.root.append(colors);

    const ranges = document.createElement('div');
    ranges.className = 'water-range-grid';
    for (const [key,label,min,max,step] of RANGES) {
      const wrap = document.createElement('label');
      const title = document.createElement('span'); title.textContent = label;
      const output = document.createElement('output'); output.textContent = this.format(this.config[key]);
      const input = document.createElement('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = step; input.value = this.config[key]; input.dataset.waterKey = key;
      output.dataset.outputFor = key;
      wrap.append(title,output,input); ranges.append(wrap);
    }
    this.root.append(ranges);

    const actions = document.createElement('div');
    actions.className = 'water-editor-actions';
    const downloadButton = this.button('Download JSON', () => this.download());
    const load = this.button('Load JSON', () => this.fileInput.click());
    const reset = this.button('Reset defaults', () => { this.selectedPreset = ''; this.setValues(this.defaults); });
    const saveServer = this.button('Save to Server', () => this.saveToServer());
    actions.append(downloadButton, load, reset, saveServer); this.root.append(actions);
    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file'; this.fileInput.accept = 'application/json,.json'; this.fileInput.hidden = true;
    this.fileInput.addEventListener('change', () => this.loadFile());
    this.root.append(this.fileInput);
    this.status = document.createElement('p');
    this.status.className = 'control-hint water-editor-status';
    this.status.textContent = 'Changes apply immediately. Save to Server makes them the default for future sessions; login is required.';
    this.root.append(this.status);
  }

  button(text, action) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'secondary-action'; button.textContent = text;
    button.addEventListener('click', action); return button;
  }

  format(value) { return Number(value).toFixed(Math.abs(value) < 0.1 ? 3 : 2).replace(/0+$/,'').replace(/\.$/,''); }

  setValues(values) {
    this.config = { ...this.defaults, ...values };
    this.render();
    this.apply();
  }

  async loadFile() {
    const file = this.fileInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const next = { ...this.defaults };
      for (const key of Object.keys(next)) {
        if (parsed[key] !== undefined) next[key] = parsed[key];
      }
      this.selectedPreset = '';
      this.setValues(next);
      this.status.textContent = 'Loaded ' + file.name + ' · applied live.';
    } catch (error) {
      this.status.textContent = 'Could not load JSON: ' + error.message;
    }
    this.fileInput.value = '';
  }

  async requestServerState() {
    const response = await fetch('/core-game-3/water-config.php', {
      headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not check editor access.');
    this.serverAuthenticated = Boolean(data.authenticated);
    this.csrfToken = data.csrf || null;
    return data;
  }

  async saveToServer() {
    const button = [...this.root.querySelectorAll('button')].find(item => item.textContent === 'Save to Server');
    if (button) button.disabled = true;
    try {
      if (!this.csrfToken) await this.requestServerState();
      if (!this.serverAuthenticated || !this.csrfToken) {
        const password = window.prompt('Enter the Environment Editor password to save water settings:');
        if (password === null) return;
        const login = await fetch('/core-game-3/water-config.php', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ action: 'login', password })
        });
        const loginData = await login.json();
        if (!login.ok) throw new Error(loginData.error || 'Editor login failed.');
        this.serverAuthenticated = true;
        this.csrfToken = loginData.csrf;
      }

      const response = await fetch('/core-game-3/water-config.php', {
        method: 'POST', credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Core-CSRF': this.csrfToken
        },
        body: JSON.stringify({ action: 'save', config: { version: 1, ...this.config } })
      });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) {
        this.csrfToken = null;
        this.serverAuthenticated = false;
      }
      if (!response.ok) throw new Error(data.error || 'Water settings could not be saved.');
      this.status.textContent = 'Saved to server · data/environment/water.json · ' + new Date(data.updated_at).toLocaleTimeString();
    } catch (error) {
      this.status.textContent = 'Save failed: ' + error.message;
    } finally {
      if (button) button.disabled = false;
    }
  }

  download() {
    const blob = new Blob([JSON.stringify({ version:1, ...this.config }, null, 2) + '\n'], { type:'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'water.json'; anchor.click();
    URL.revokeObjectURL(url);
    this.status.textContent = 'Downloaded water.json. Replace data/environment/water.json to make it the server default.';
  }
}
