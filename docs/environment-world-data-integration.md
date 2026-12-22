# Environment World-Data Integration

**Status:** First authoritative data slice implemented; terrain parity remains in progress  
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
- The endpoint resolves the universe/system/world hierarchy using the existing CORE derivation labels and SHA-256 seed derivation inputs.
- It generates the Traveller-style UWP using the existing profile roll positions and hexadecimal encoding.
- It applies the shared environmental policy:
  - A solid surface excludes gas giants and asteroids.
  - Surface water requires a solid body, non-zero atmosphere, and non-zero hydrographics.
  - Hydrographics fraction is UWP hydrographics divided by ten when surface water is allowed.
  - Ordinary vegetation requires a solid body, atmosphere code 4–9, and non-zero hydrographics.
- The Environment Workbench now requests the server payload and displays the universe/system/world IDs, hierarchical seeds, UWP, and environmental eligibility.
- The preview's terrain style and relief are now selected from the server-returned world profile rather than a user-entered demo profile.

The endpoint currently uses the legacy generator's default universe settings. It is a development read path, not yet the persistent world-generation service.

## Explicit remaining gaps

This is not yet full legacy-generator parity:

1. Port the full universe generation settings and classification behavior, including all returned system metadata.
2. Port complete world profile output, including physical estimates and moon records.
3. Port the authoritative planetary geography generator and its deterministic geographic records.
4. Port persistent terrain definitions and climate baselines as separate generation domains.
5. Add parity tests using fixed legacy fixtures (including Universe seed `1337` → System 01 → World 01-5).
6. Add the persistent baseline/persistent-state boundary before any regeneration or save operation.
7. Replace the current Three.js demonstration height field with a renderer that consumes the authoritative spherical terrain/geography payload.

Until item 7 is complete, the visible terrain mesh is still a renderer preview. It uses the authoritative world seed as an input and UWP-derived profile constraints, but it is not the legacy CORE spherical geography/terrain output. Do not mark terrain parity complete.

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

The response includes schema version, universe identity, constellation identity/seed, system identity/seed, world identity/seed/UWP, and the shared environmental eligibility flags. Invalid inputs or unavailable system/world slots return HTTP 400 with a JSON error.

## Verification target

Use the established legacy fixture only when the matching generator version and saved generation settings are available:

- Universe seed: `1337`
- Constellation: `01`
- System: `01`
- World: `01-5`

The current endpoint uses the current legacy generator's default settings; a fixture created by an earlier generator version or a saved universe with non-default settings may have different system IDs/ordinals or world counts. Compare against the exact legacy generator version and settings that produced the fixture. The automated endpoint test currently verifies repeatability, seed/UWP shape, environmental eligibility, and invalid-input handling; it does not yet prove full legacy fixture parity. Browser visual acceptance is separate from data parity.


## Ported planetary generator modules

The next integration slice now includes the legacy CORE generator implementations under `app/Modules/Universe/`:

- `WorldEnvironmentProfile.php` — shared UWP environmental policy.
- `PlanetaryGeographyGenerator.php` — deterministic 20×16 default geography and location records.
- `PlanetaryTerrainGenerator.php` — persistent terrain-generation definition, including deterministic terrain seed and fully-hydrographic starter-island rule.
- `PlanetaryClimateGenerator.php` — independent climate baseline and moisture seed.

These files are ported from the legacy `mudgw2/Core-Game` source without replacing their generation algorithms. They are loaded by the application bootstrap and covered by `tests/php/PlanetaryGenerationTest.php`. This patch establishes and tests the domain layer; the HTTP payload and Three.js renderer are not yet switched to consume these records. That is the following integration step, and no terrain-parity completion is claimed here.
