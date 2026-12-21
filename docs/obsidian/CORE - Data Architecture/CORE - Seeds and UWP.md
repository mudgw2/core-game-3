# CORE 3.0 — Seeds and UWP

**Status:** Direction accepted; exact profile schema to be specified  
**Effective date:** 2026-12-21

## 1. Purpose

Seeds and UWP are central to CORE's procedural universe and world model. They are related but not interchangeable.

This note treats UWP as the Traveller-style **Universal World Profile**, consistent with CORE's Traveller inspiration. Exact encoding and field semantics must be confirmed in the detailed world-generation specification before implementation.

## 2. Seed responsibilities

A seed is an input to deterministic generation and universe/world resolution.

The generation identity should account for:
- Accepted/normalized seed value.
- Generator name and version.
- Relevant generation configuration.
- Any parent generation context (for example, universe, sector, or system seed derivation).

A seed is not:
- A persistent entity ID.
- An account or character ID.
- An authorization credential.
- A complete description of the resulting world.
- A replacement for a UWP.

The same supported generation inputs should reproduce the same generated baseline. A change to generator version or relevant configuration may intentionally produce a different baseline and must be tracked.

## 3. UWP responsibilities

UWP is a structured description of a world. Traveller-style profile fields commonly describe dimensions such as:
- Starport.
- Size.
- Atmosphere.
- Hydrographics.
- Population.
- Government.
- Law level.
- Technology level.

Additional Traveller profile extensions may be relevant, but the exact field set and encoding must be explicitly chosen rather than assumed.

The UWP should influence the generated world's properties and environmental rules. For example, physical fields can inform world scale, atmosphere, surface liquid coverage, and environmental conditions. Social/technological fields can inform settlements, infrastructure, equipment availability, and other game systems when those systems are designed.

Do not assume that a single UWP value directly determines a complete terrain mesh. Define the mapping from profile fields to generated parameters and environmental outcomes.

## 4. Generation data flow

A proposed logical flow is:

1. Resolve the universe and its generation context.
2. Normalize the seed and select the generator version/configuration.
3. Generate or resolve a world profile (UWP) according to the applicable world-generation rules.
4. Derive world parameters from the profile.
5. Generate the baseline world/environment from the deterministic inputs.
6. Assign stable IDs to persistent world entities.
7. Store or cache generated baseline data according to the persistence strategy.
8. Apply persistent gameplay changes separately from the generated baseline.

The generator must not silently overwrite persistent changes when regenerating or rebuilding a baseline.

## 5. Data separation

Keep the following concepts distinct:

| Concept | Purpose |
|---|---|
| Seed | Deterministic generation input |
| Generator version | Identifies the rules used to generate content |
| Generation configuration | Additional inputs affecting output |
| UWP | Structured world profile |
| World ID | Stable identity of the world entity |
| Generated baseline | Reproducible initial world data |
| Persistent state | Changes made after generation |

## 6. Reproducibility requirements

Tests should establish that:
- The same seed, generator version, configuration, and profile rules produce equivalent baseline output.
- Different seeds can produce different output while remaining valid.
- Generator-version changes are explicit and testable.
- A world ID is stable and distinct from the seed.
- Persistent changes survive reloads and do not disappear during baseline regeneration.
- Profile validation rejects invalid or unsupported values.
- UWP-to-world parameter mapping is deterministic and documented.

## 7. Open questions

- Which exact Traveller UWP encoding/version will CORE use?
- Are profile values generated from the seed, selected by an administrator, or editable through game systems?
- Which fields are mandatory and which are extensions?
- How are gas giants, asteroid belts, moons, artificial habitats, and non-standard worlds represented?
- Which UWP fields affect physical environment generation, and which affect civilization/gameplay systems?
- How are profile changes versioned after a world has persistent state?
