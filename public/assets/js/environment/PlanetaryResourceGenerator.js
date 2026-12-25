/**
 * CORE planetary resource definitions and deterministic distribution model.
 *
 * This is world-generation data, not a crafting implementation. Abundance is
 * a normalized potential (0..1); later extraction and crafting systems can
 * interpret it without changing the planetary generation contract.
 */

export const RESOURCE_DEFINITIONS = Object.freeze([
  { id: 'stone', name: 'Common Stone', category: 'mineral', unit: 'kg', basic: true, base: 0.72, depth: 'surface', tags: ['construction', 'aggregate'] },
  { id: 'iron_ore', name: 'Iron Ore', category: 'mineral', unit: 'kg', basic: true, base: 0.34, depth: 'shallow', tags: ['ferrous', 'industrial'] },
  { id: 'copper_ore', name: 'Copper Ore', category: 'mineral', unit: 'kg', basic: true, base: 0.22, depth: 'shallow', tags: ['conductive', 'industrial'] },
  { id: 'aluminum_ore', name: 'Aluminum Ore', category: 'mineral', unit: 'kg', basic: true, base: 0.24, depth: 'shallow', tags: ['lightweight', 'industrial'] },
  { id: 'silicate', name: 'Silicate', category: 'mineral', unit: 'kg', basic: true, base: 0.48, depth: 'surface', tags: ['glass', 'ceramic'] },
  { id: 'carbon', name: 'Carbon', category: 'mineral', unit: 'kg', basic: true, base: 0.18, depth: 'surface', tags: ['chemical', 'organic-precursor'] },
  { id: 'sulfur', name: 'Sulfur', category: 'mineral', unit: 'kg', basic: true, base: 0.12, depth: 'surface', tags: ['chemical'] },
  { id: 'water_ice', name: 'Water / Ice', category: 'volatile', unit: 'kg', basic: true, base: 0.16, depth: 'surface', tags: ['water', 'life-support'] },
  { id: 'nickel_ore', name: 'Nickel Ore', category: 'mineral', unit: 'kg', basic: false, base: 0.12, depth: 'shallow', tags: ['alloy'] },
  { id: 'chromium_ore', name: 'Chromium Ore', category: 'mineral', unit: 'kg', basic: false, base: 0.09, depth: 'shallow', tags: ['alloy', 'corrosion-resistant'] },
  { id: 'rare_metals', name: 'Rare Metals', category: 'mineral', unit: 'kg', basic: false, base: 0.035, depth: 'deep', tags: ['advanced-electronics'] },
  { id: 'crystal', name: 'Crystalline Deposits', category: 'mineral', unit: 'kg', basic: false, base: 0.045, depth: 'shallow', tags: ['optical', 'specialty'] },
  { id: 'hydrogen', name: 'Hydrogen', category: 'gas', unit: 'm3', basic: true, base: 0.12, depth: 'atmosphere', tags: ['fuel', 'chemical'] },
  { id: 'helium', name: 'Helium', category: 'gas', unit: 'm3', basic: false, base: 0.035, depth: 'atmosphere', tags: ['industrial', 'cryogenic'] },
  { id: 'nitrogen', name: 'Nitrogen', category: 'gas', unit: 'm3', basic: true, base: 0.10, depth: 'atmosphere', tags: ['life-support', 'chemical'] },
  { id: 'carbon_dioxide', name: 'Carbon Dioxide', category: 'gas', unit: 'm3', basic: true, base: 0.08, depth: 'atmosphere', tags: ['chemical', 'carbon-source'] },
  { id: 'methane', name: 'Methane', category: 'gas', unit: 'm3', basic: false, base: 0.025, depth: 'atmosphere', tags: ['fuel', 'chemical'] },
  { id: 'ammonia', name: 'Ammonia', category: 'gas', unit: 'm3', basic: false, base: 0.018, depth: 'atmosphere', tags: ['chemical', 'fertilizer'] },
  { id: 'organics', name: 'Organic Matter', category: 'biological', unit: 'kg', basic: true, base: 0.08, depth: 'surface', tags: ['biological', 'crafting'] }
]);

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;

export class PlanetaryResourceGenerator {
  constructor() {
    this.version = 'planetary-resources-v1';
    this.profile = null;
    this.seed = 0;
  }

  hash(value) {
    let hash = 2166136261;
    const text = String(value);
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return hash >>> 0;
  }

  lattice(x, z, salt = 0) {
    let value = this.seed ^ Math.imul(x, 0x1f123bb5) ^ Math.imul(z, 0x5f356495) ^ salt;
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
  }

  noise(x, z, salt = 0) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx0 = x - ix, fz0 = z - iz;
    const fx = fx0 * fx0 * (3 - 2 * fx0), fz = fz0 * fz0 * (3 - 2 * fz0);
    const a = lerp(this.lattice(ix, iz, salt), this.lattice(ix + 1, iz, salt), fx);
    const b = lerp(this.lattice(ix, iz + 1, salt), this.lattice(ix + 1, iz + 1, salt), fx);
    return lerp(a, b, fz);
  }

  readAtmosphereComposition(worldData) {
    const candidates = [
      worldData?.atmosphere?.composition,
      worldData?.atmosphere?.gases,
      worldData?.atmosphere?.parameters?.composition,
      worldData?.climate?.atmosphere?.composition,
      worldData?.geography?.atmosphere?.composition
    ];
    for (const candidate of candidates) {
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) return candidate;
    }
    return {};
  }

  generate({ worldData, seed }) {
    const world = worldData?.world ?? {};
    const geography = worldData?.geography ?? {};
    const uwp = String(world.uwp ?? '').toUpperCase();
    const atmosphereCode = Number.parseInt(uwp[2], 16);
    const hydroCode = Number.parseInt(uwp[3], 16);
    const sizeCode = Number.parseInt(uwp[1], 16);
    const atmosphere = Number.isFinite(atmosphereCode) ? atmosphereCode : 0;
    const hydrographics = Number.isFinite(hydroCode) ? hydroCode : 0;
    const size = Number.isFinite(sizeCode) ? sizeCode : 0;
    const climate = worldData?.climate?.parameters ?? {};
    const temperature = Number(climate.mean_surface_temperature_c ?? 12);
    const composition = this.readAtmosphereComposition(worldData);
    const geologyText = JSON.stringify(geography?.geology ?? geography?.planet?.composition ?? {});
    const geologyHash = this.hash(geologyText);
    this.seed = this.hash(String(seed) + '|resource-profile|v1');

    const modifiers = {
      metallic: clamp(0.82 + ((geologyHash & 255) / 255 - 0.5) * 0.32, 0.58, 1.08),
      silicate: clamp(0.9 + (((geologyHash >>> 8) & 255) / 255 - 0.5) * 0.24, 0.72, 1.08),
      volatile: clamp(0.35 + hydrographics / 10 * 0.52 + (temperature < -20 ? 0.18 : 0), 0.12, 1.05),
      carbon: clamp(0.42 + (atmosphere >= 4 && atmosphere <= 9 ? 0.18 : 0) + (hydrographics > 0 ? 0.12 : 0), 0.18, 0.9),
      organics: atmosphere >= 4 && atmosphere <= 9 && hydrographics > 0 && temperature > -15 ? 1 : 0.08,
      volcanic: clamp((atmosphere === 0 ? 0.12 : 0.28) + (temperature > 80 ? 0.42 : 0) + (size >= 6 ? 0.12 : 0), 0.08, 0.9)
    };

    const gasAliases = {
      hydrogen: ['hydrogen', 'h2'], helium: ['helium', 'he'], nitrogen: ['nitrogen', 'n2'],
      carbon_dioxide: ['carbon_dioxide', 'carbon dioxide', 'co2'],
      methane: ['methane', 'ch4'], ammonia: ['ammonia', 'nh3']
    };
    const gasFractions = {};
    for (const [id, aliases] of Object.entries(gasAliases)) {
      const key = Object.keys(composition).find(name => aliases.includes(name.toLowerCase()));
      const raw = key ? Number(composition[key]?.fraction ?? composition[key]?.percentage ?? composition[key]) : NaN;
      gasFractions[id] = Number.isFinite(raw) ? clamp(raw > 1 ? raw / 100 : raw) : null;
    }

    const resources = RESOURCE_DEFINITIONS.map(definition => {
      let modifier = 1;
      if (definition.id === 'stone' || definition.id === 'silicate') modifier = modifiers.silicate;
      else if (['iron_ore', 'copper_ore', 'aluminum_ore', 'nickel_ore', 'chromium_ore', 'rare_metals'].includes(definition.id)) modifier = modifiers.metallic;
      else if (definition.id === 'water_ice') modifier = modifiers.volatile;
      else if (definition.id === 'carbon' || definition.id === 'carbon_dioxide' || definition.id === 'methane') modifier = modifiers.carbon;
      else if (definition.id === 'sulfur') modifier = modifiers.volcanic;
      else if (definition.id === 'organics') modifier = modifiers.organics;
      else if (definition.category === 'gas') modifier = atmosphere === 0 ? 0.015 : clamp(atmosphere / 10, 0.08, 1);

      const gasFraction = gasFractions[definition.id];
      const baseAbundance = gasFraction !== null && gasFraction !== undefined
        ? clamp(Math.max(definition.basic ? 0.025 : 0.004, gasFraction * 1.8))
        : clamp(definition.base * modifier);
      // Basic starter materials retain a small trace-level availability even
      // on chemically hostile or compositionally unusual worlds.
      const abundance = definition.basic ? Math.max(0.025, baseAbundance) : baseAbundance;
      const variation = 0.82 + this.lattice(this.hash(definition.id), this.hash(definition.category), 0x2f13) * 0.36;
      return {
        id: definition.id,
        name: definition.name,
        category: definition.category,
        unit: definition.unit,
        basic: definition.basic,
        depth: definition.depth,
        tags: [...definition.tags],
        abundance: clamp(abundance * variation),
        source: definition.category === 'gas' ? 'atmosphere-or-trace' : 'geological-potential'
      };
    });

    this.profile = {
      version: this.version,
      worldId: String(world.id ?? ''),
      worldSeed: String(world.seed ?? ''),
      terrainSeed: String(seed),
      uwp,
      basis: {
        atmosphere,
        hydrographics,
        size,
        meanSurfaceTemperatureC: temperature,
        geologySignature: geologyHash.toString(16).padStart(8, '0')
      },
      resources,
      notes: [
        'Abundance is a normalized generation potential, not a measured reserve or extraction yield.',
        'Basic resources retain trace availability so early crafting is not blocked.',
        'Spatial deposits are deterministic and sampled separately from world-wide abundance.'
      ]
    };
    return this.profile;
  }

  sample(resourceId, xMetres, zMetres) {
    if (!this.profile) return 0;
    const resource = this.profile.resources.find(item => item.id === resourceId);
    if (!resource) return 0;
    const salt = this.hash(resourceId);
    const x = Number(xMetres) / 18000;
    const z = Number(zMetres) / 18000;
    const regional = this.noise(x * 0.72, z * 0.72, salt);
    const local = this.noise(x * 2.8 + 31.7, z * 2.8 - 17.3, salt ^ 0x7a31);
    const deposit = this.noise(x * 0.22 - 11.2, z * 0.22 + 7.9, salt ^ 0x31d7);
    const concentration = clamp(0.48 + (regional - 0.5) * 0.62 + (local - 0.5) * 0.28 + (deposit - 0.5) * 0.52);
    return clamp(resource.abundance * concentration * 1.8);
  }

  getResource(resourceId) {
    return this.profile?.resources.find(item => item.id === resourceId) ?? null;
  }
}
