# Environment World-Data Integration Contract

**Status:** Specification gate — implementation must not guess missing domain rules  
**Date:** 2026-12-22

## Purpose

Connect the Three.js Environment Workbench to CORE's authoritative world-generation output. The browser renderer must consume a resolved world profile and generated environment parameters; it must not become a second UWP or universe generator.

## Authority and boundaries

- PHP owns seed normalization/resolution, generator identity/version, UWP validation, world resolution, and persistence.
- The browser receives a validated, read-only environment payload and renders it.
- Three.js must not derive or mutate universe identity, world identity, UWP, or authoritative seed values.
- A seed is a deterministic generation input, not an entity ID.
- UWP is a structured world profile, not a seed.
- Generated baseline and persistent gameplay state remain separate. Rebuilding a baseline must not overwrite persistent changes.
- Independent generation domains must use the approved CORE seed-derivation rules once those rules are specified. Do not invent child-seed names, numeric formats, hash algorithms, or derivation order.

## Source-of-truth notes

The current accepted direction is documented in:
- `docs/obsidian/CORE - Data Architecture/CORE - Seeds and UWP.md`
- `docs/obsidian/CORE - System Architecture/CORE - System Architecture 3.0.md`
- `DECISIONS.md` (DEC-006)

The Seeds and UWP note explicitly leaves the exact profile schema and encoding to a detailed world-generation specification. The current repository does not yet define an authoritative UWP schema, field encoding, seed hierarchy/derivation algorithm, world repository, or PHP world-generation service. Therefore, no production UWP mapping or seed resolver can safely be implemented yet.

## Required specification decisions before backend integration

1. **UWP schema:** select the exact Traveller-compatible profile version/encoding; define mandatory fields, extensions, valid ranges, and validation errors.
2. **World types:** define representation for terrestrial worlds, gas giants, asteroid belts, moons, artificial habitats, and any unsupported types.
3. **Seed hierarchy:** specify exact parent/child levels, canonical field names, accepted seed format, normalization, derivation algorithm, and stable test vectors. Do not assume that a proposed hierarchy such as universe/constellation/system/world is already accepted.
4. **Generator identity:** define generator names, versions, configuration versioning, and compatibility behavior.
5. **UWP authority:** decide whether UWP is generated from seed, selected by an administrator, or editable through game systems; define how changes are versioned.
6. **Environmental mapping:** document deterministic mappings from physical UWP fields to planetary scale, atmospheric parameters, hydrographic coverage, climate constraints, and allowed environmental ranges. Do not map social fields directly to terrain.
7. **Baseline and persistence:** define world IDs, generated-baseline storage/cache, persistent-state overlay, and regeneration behavior.
8. **API contract:** define the PHP service/controller response, error states, authorization boundary, and browser payload schema.

## Target data flow

1. Resolve a persistent world ID through the PHP world/universe domain.
2. Resolve its authoritative generation identity: normalized seed, parent context, generator/version, and relevant configuration.
3. Load or deterministically resolve the validated UWP under the selected profile rules.
4. Derive documented physical environment parameters using a versioned deterministic mapping.
5. Produce or load the generated baseline without mutating persistent gameplay state.
6. Return a versioned, validated render payload to the Environment Workbench.
7. Let Three.js render that payload. The renderer does not invent missing profile values or silently substitute a local random world.

## Planned browser payload (illustrative shape only)

This is a responsibility outline, **not an approved schema**:

- contract/schema version
- persistent world ID
- generation identity (seed reference/value under the approved exposure policy, generator name/version, configuration version)
- UWP profile and profile version
- world type and physical dimensions
- derived atmosphere/hydrographics/climate parameters
- terrain/geology generation parameters
- deterministic subsystem seed references
- baseline revision and persistent-state revision

Exact field names, types, units, exposure rules, and required/optional status must be approved before implementation.

## Current workbench behavior

The current Environment Workbench's `CORE-ALPHA-001` input and terrain-profile/elevation controls are **temporary sandbox controls**. Its JavaScript terrain generator hashes a user-entered string locally and generates a bounded demonstration mesh. It does not resolve a CORE universe, consume an authoritative seed hierarchy, load a UWP, or represent a persistent planetary baseline.

Keep this mode clearly labelled as sandbox/demo until the backend contract and domain services exist. Do not present its output as a CORE-generated planet.

## Acceptance tests for the integration milestone

- Invalid or unsupported UWP profiles are rejected by PHP with actionable validation errors.
- The same approved world identity, normalized seed, generator version, configuration, and UWP rules reproduce the same baseline.
- A different seed can produce a different but valid baseline.
- World ID remains stable and is distinct from seed values.
- Changing one subsystem's derived seed does not alter unrelated subsystem outputs, according to the approved derivation specification.
- Generator-version/configuration changes are explicit and reproducible.
- Browser rendering uses only the server-provided validated payload.
- Regenerating a baseline does not erase persistent gameplay state.
- Browser and server diagnostics identify the world/generation revision without exposing sharing secrets or credentials.
- Browser visual acceptance confirms the generated planet is consistent with its UWP constraints.

## Implementation sequence

1. Complete the decisions above in the authoritative Obsidian specification and reconcile the accepted CORE 3.0 notes.
2. Implement PHP domain value objects/validators and deterministic seed services with test vectors.
3. Implement the world-generation application service and persistence boundary.
4. Expose a validated environment payload through a PHP endpoint.
5. Add a browser data client and adapt the Three.js generator to consume that payload.
6. Retain sandbox generation only as an explicitly separate development mode.
