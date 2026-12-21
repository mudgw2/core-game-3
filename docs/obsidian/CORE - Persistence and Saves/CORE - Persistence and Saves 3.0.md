# CORE — Persistence and Saves 3.0

**Status:** Direction accepted; storage implementation unverified  
**Effective date:** 2026-12-21

This note supplements the original persistence proposal. It clarifies generation identity and world-profile handling for CORE 3.0.

## 1. Separate generation inputs from persistent identity

A seed is a deterministic generation input. It is not the permanent ID of a universe, world, character, account, or other entity.

Persist or otherwise reliably resolve:
- Stable internal universe and world IDs.
- Normalized seed or a secure reference to the seed, according to the chosen privacy model.
- Generator name/version.
- Generation configuration/version.
- UWP schema/version and the world's profile data.
- References to generated baseline data and persistent changes.

A seed must never be treated as an authorization secret. Access is controlled by explicit membership and permission rules.

## 2. Generated baseline and persistent state

Keep two logical layers separate:

**Generated baseline:** Reproducible content derived from seed, generator version, configuration, and UWP/world-generation rules.

**Persistent state:** Changes made after generation, such as player actions, discovered information, ownership, resource depletion, construction, or other durable world changes when those systems are implemented.

The persistence design must define how both layers are resolved at runtime. Regeneration or generator upgrades must not silently erase persistent state.

## 3. UWP persistence

Store the world profile as structured, validated data associated with a stable world ID. Record the UWP schema/profile version and any generation metadata needed to explain how it was created.

The UWP and generated environment must not become inconsistent without an explicit, versioned operation. If a profile is changed after gameplay state exists, define whether the change is cosmetic, affects future generation only, requires a migration, or is disallowed.

## 4. Safe storage

The original JSON/flat-file direction remains provisional until verified under actual CORE 3.0 requirements. Before shared or concurrent writes are enabled, test:
- Atomic write/replace behavior.
- File locking or serialized writes.
- Multi-record update consistency.
- Backup and restoration.
- Corrupt/truncated JSON handling.
- Permission and path safety.
- Schema validation and migration.
- Recovery from interrupted operations.

Never use the seed as a file path without safe normalization and path handling.

## 5. Acceptance tests

- Same supported generation inputs resolve to the same baseline.
- Stable world and universe IDs remain independent from display names and seed text.
- UWP data validates against its declared schema.
- Persistent changes survive application restart.
- Regeneration does not erase persistent changes.
- A world resolves to the correct universe and persistent dataset.
- Private account/character data remains isolated.
- Concurrent update behavior is tested before multiplayer writes are allowed.
