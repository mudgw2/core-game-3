# Environment World-Data Integration

**Status:** Full legacy generator data path connected; spherical renderer integration and fixture parity remain in progress  
**Date:** 2026-12-22

## Purpose

Connect the Three.js Environment Workbench to the established CORE world-generation rules. The browser must consume server-resolved world identity, hierarchical seeds, UWP, and environmental eligibility. It must not invent universe or world identity.

## Existing CORE source of truth

The established implementation is in the legacy CORE repository, `mudgw2/Core-Game`, under `app/Modules/Universe/`:

- `UniverseGenerator.php` — normalized universe seed, deterministic universe identity, Universe → Constellation → System hierarchy, default generation settings, and deterministic constellation/system child seeds.
- `WorldGenerator.php` — system-seed/world-slot derivation, world seed, world ID, Traveller-style eight-character UWP, world type, physical estimates, and moon records.
- `WorldEnvironmentProfile.php` — shared UWP atmosphere/hydrographics interpretation and surface-water/ordinary-vegetation eligibility.
- `PlanetaryGeographyGenerator.php` — deterministic UWP-informed planetary geography, hydrographics fraction, stable geographic cells, population centers, and spaceports.
- `PlanetaryTerrainGenerator.php` — persistent spherical fractal terrain parameters and UWP-derived water/atmosphere constraints.
- `PlanetaryClimateGenerator.php` — independent climate baseline derived from the world seed and shared environmental profile.

These are existing rules, not proposals. CORE 3.0 should port or reuse them deliberately and preserve their deterministic outputs.

## First integration slice in CORE 3.0

Implemented:

- `app/Http/EnvironmentWorldDataController.php` exposes a read-only JSON endpoint at `/environment-world.php`.
- The endpoint calls the ported legacy `UniverseGenerator` and `WorldGenerator` modules directly; the controller no longer reimplements their seed and profile rolls.
- The returned world includes the legacy UWP, physical estimates, and moon records.
- The endpoint invokes the ported geography, terrain-definition, and climate generators and returns all three records alongside the shared environmental profile.
- It applies the shared environmental policy:
  - A solid surface excludes gas giants and asteroids.
  - Surface water requires a solid body, non-zero atmosphere, and non-zero hydrographics.
  - Hydrographics fraction is UWP hydrographics divided by ten when surface water is allowed.
  - Ordinary vegetation requires a solid body, atmosphere code 4–9, and non-zero hydrographics.
- The Environment Workbench now requests the server payload and displays the universe/system/world IDs, hierarchical seeds, UWP, and environmental eligibility.
- The preview uses the server-provided terrain seed and selected terrain parameters; the workbench also reports geography cell count, climate baseline, and moon count.
- The endpoint currently uses the legacy generator's default universe settings. It is a development read path, not yet the persistent world-generation service.

## Explicit remaining gaps

The legacy generation modules are now connected end-to-end through the development endpoint. Remaining work:

Implemented in this slice:
- A dedicated `SphericalTerrainGenerator` creates a deterministic Three.js sphere from the server terrain seed.
- The renderer maps the returned geography cells onto a spherical latitude/longitude surface and applies their authoritative water/land classification.
- A separate ocean shell provides a consistent sea level while land relief rises above it.
- Terrain elevation, ocean depth, domain warping, mountain/hill thresholds, and detail frequency are read from the server terrain definition.
- Fully hydrographic worlds receive the server-defined deterministic starter island.
- The workbench reports spherical mesh metrics and geographic pointer coordinates.
- A small surface beacon provides a visible scale reference; camera reset and zoom support inspection.
- Terrain detail controls both mesh density and multi-frequency relief amplitude, rather than changing tessellation alone.

Remaining work:
1. Add fixed-fixture parity tests against the exact legacy generator version and settings (including Universe seed `1337` → System 01 → World 01-5).
2. Refine coastlines and spherical projection so geographic cell boundaries are smooth and globally area-consistent.
3. Integrate climate and UWP eligibility into biome/material selection, vegetation, and weather.
4. Add the persistent baseline/persistent-state boundary before any regeneration or save operation.

This is the first spherical renderer consuming authoritative generation records; it is not a baked legacy heightmap or final terrain parity. Browser visual acceptance and further coastline/biome refinement remain outstanding.

## Authority and boundaries

- PHP owns seed normalization, universe/system/world resolution, UWP generation, environmental policy, generator versions, and persistence.
- The browser receives a read-only versioned payload and renders it.
- Seed values are generation inputs; entity IDs remain distinct and stable.
- UWP is a structured world profile, not a seed.
- Geography, terrain, and climate remain separate generation domains.
- Generated baseline and persistent gameplay state must remain separate. Regeneration must never overwrite persistent changes.

## Endpoint

`GET /core-game-3/environment-world.php?seed=1337&system=1&world=5`

Parameters:
- `seed`: required after trimming, 1–120 characters.
- `system`: 1-based generated system ordinal.
- `world`: 1-based orbital slot within the selected system.

The schema-version-2 response includes universe settings and counts, constellation identity/seed, system identity/seed/classification/star, the full world profile (including physical estimates and moons), environmental eligibility, geography, terrain definition, and climate baseline. Invalid inputs or unavailable system/world slots return HTTP 400 with a JSON error.

## Verification target

Use the established legacy fixture only when the matching generator version and saved generation settings are available:

- Universe seed: `1337`
- Constellation: `01`
- System: `01`
- World: `01-5`

The current endpoint uses the current legacy generator's default settings; a fixture created by an earlier generator version or a saved universe with non-default settings may have different system IDs/ordinals or world counts. Compare against the exact legacy generator version and settings that produced the fixture. The automated endpoint test currently verifies repeatability, seed/UWP shape, environmental eligibility, and invalid-input handling; it does not yet prove full legacy fixture parity. Browser visual acceptance is separate from data parity.


## Ported legacy generator modules

CORE 3.0 now includes the legacy CORE generator implementations under `app/Modules/Universe/`:

- `WorldEnvironmentProfile.php` — shared UWP environmental policy.
- `PlanetaryGeographyGenerator.php` — deterministic 20×16 default geography and location records.
- `PlanetaryTerrainGenerator.php` — persistent terrain-generation definition, including deterministic terrain seed and fully-hydrographic starter-island rule.
- `PlanetaryClimateGenerator.php` — independent climate baseline and moisture seed.

The universe and world generators are direct ports from `mudgw2/Core-Game`; the geography, terrain, and climate modules are also ported from that source. The endpoint now calls these modules and returns their generated records. The endpoint regression test verifies deterministic payload shape, world physical/moon data, geography dimensions, and seed continuity. Node tests verify deterministic spherical geometry, geography-driven water coverage, starter-island placement, and meaningful low/high detail differences in both mesh density and relief. The spherical renderer is implemented, while fixed-fixture parity and further browser visual acceptance remain outstanding.

## Canonical environment contract (schema 3)

The environment endpoint now delegates planetary assembly to
`Core\\Modules\\Universe\\PlanetaryEnvironmentBuilder`. This is the
single orchestration boundary for the environmental profile, geography,
climate, and terrain definitions.

The response includes `environment_contract`:

- `version`: contract version (currently 1).
- `fingerprint`: deterministic SHA-256 fingerprint for the selected world,
  UWP, geography fingerprint, terrain seed, and climate test profile.
- `identity`: explicit world ID, world seed, UWP, and source fingerprints.

The browser validates this contract before constructing the renderer. Geography,
terrain, and climate must all identify the same world ID and seed. Their UWP
atmosphere/hydrographics values must agree with the environment profile and
terrain's effective surface-water fraction. A mismatch is an initialization
error rather than silently rendering a partially unrelated world.

The environment contract is a data-integrity boundary, not a claim that the
current geography and local terrain algorithms already share one identical
global height field. Aligning those representations is the next refactor stage.
