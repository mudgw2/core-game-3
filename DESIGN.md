# CORE 3.0 — Product and Game Design

**Status:** Current design direction; detailed gameplay/UI requirements remain under reconciliation  
**Last reconciled:** 2026-12-21

## Authority

The original Obsidian design notes are the starting point, but the owner has confirmed that they are incomplete and require updating. The current 3.0 direction is recorded in:

- `docs/obsidian/CORE - Project Overview/CORE 3.0 Direction and Scope.md`
- `docs/obsidian/CORE - Design Principles/CORE - Design Principles 3.0.md`
- `docs/obsidian/CORE - System Architecture/CORE - System Architecture 3.0.md`
- `docs/obsidian/CORE - Data Architecture/CORE - Seeds and UWP.md`
- `docs/obsidian/CORE - Persistence and Saves/CORE - Persistence and Saves 3.0.md`
- `docs/obsidian/CORE - Development Roadmap/CORE 3.0 Development Roadmap.md`

Do not invent missing screens, workflows, mechanics, or data contracts. Preserve proposed versus accepted versus implemented distinctions.

## Product scope

CORE is a personal browser-based science-fiction sandbox, drawing on EVE Online, Astrox Imperium, Starfinder 1st Edition, and Traveller. It is intended to support procedural universes, characters, exploration, persistent world state, and future shared-universe capabilities.

CORE 1 and CORE 2 are reference-only projects. Do not modify their code or persistent data as part of CORE 3.0.

## First player-facing proof

Before broad application/gameplay work, demonstrate a viable, navigable 3D environment in the browser using Three.js. The proof must show a correctly rendered real GLB, visible world/terrain, player/avatar at correct scale and ground relationship, usable camera, movement, ground contact, collision/navigation constraints, and stable runtime behavior. The owner must inspect and accept the actual browser experience.

An avatar-only page or isolated model viewer is not the requested result.

## Visual/runtime technology

- Three.js only; Babylon.js is prohibited.
- Free/open-source tools and libraries only.
- Use latest stable compatible JavaScript library releases, verifying official release data and pinning exact versions.
- Blender is installed on the Ubuntu Apache2 host and may be used for future asset workflows after verification.
- Use properly licensed assets and record provenance.

## Code organization

No monolithic PHP pages or giant JavaScript files. Keep page composition, domain logic, persistence, rendering, player controls, camera, networking, and UI responsibilities in cohesive modules. No unnecessary micro-fragmentation.

## Seeds and UWP

Seeds drive deterministic generation and identity resolution in combination with generator version/configuration. UWP is provisionally the Traveller-style Universal World Profile and describes world characteristics. UWP is not a seed or entity ID. Its schema and exact influence on world/environment generation must be documented before implementation.

## Multiplayer

Multiplayer remains a future capability and architecture decision. The library is not selected. Colyseus from CORE 2 may be evaluated but is not pre-approved. Do not make the first local environment proof depend on multiplayer.

## User interface and gameplay details

The exact navigation, screens, visual language, player lifecycle, controls, HUD, administration, and gameplay loop must be reconciled from the existing Obsidian notes and owner-approved decisions. Do not fill gaps by inventing a new UI or mechanics.

## Acceptance

For each milestone, define observable acceptance criteria. For 3D behavior, include browser visual and interactive verification; static tests alone are insufficient. Record actual test commands, observed results, and remaining limitations.

## Golden UI rule — no borders

**Do not use borders on UI elements unless the owner explicitly requests them.** This is a project-wide rule, not a suggestion or a default that can be overridden by an agent's design preference.

Do not add borders to panels, cards, containers, sections, buttons, tabs, menus, list items, form controls, or other UI elements by default. Subtle, transparent, low-contrast, and one-pixel borders are still borders and are not exceptions.

Use spacing, alignment, typography, contrast, and restrained surface/background differences to establish hierarchy. Form controls must also be borderless by default; provide clear focus and interaction states without introducing borders. Before considering a UI task complete, inspect the CSS and rendered interface for unintended borders.

A border is allowed only when the owner specifically requests or explicitly approves that bordered treatment.
