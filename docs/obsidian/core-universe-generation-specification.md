# CORE Universe Generation Specification

**Status:** Initial design baseline  
**Target:** CORE Game 3  
**Reference implementation:** `mudgw2/Core-Game` (legacy repository)  
**Primary design basis:** Traveller RPG world and sector generation, with CORE physical-astronomy extensions  
**Scope:** Natural universe, stellar systems, physical worlds, and exploration knowledge. Civilization generation is explicitly deferred.

---

## 1. Design principles

1. **Natural universe first.** The default universe is generated as an astronomical and physical environment. It is not assumed to be populated by civilizations.
2. **Traveller is the rules foundation.** Where Traveller defines a generation procedure, table, dice roll, modifier, classification, or profile, CORE should implement that rule faithfully unless a documented CORE option explicitly changes it.
3. **Separate existence from discovery.** Generated facts describe what exists. A separate exploration/knowledge layer describes what the player has detected, surveyed, or confirmed.
4. **Separate generation, simulation, and rendering.** Generators create canonical data; simulation computes time-dependent states; renderers visualize those states.
5. **Deterministic and reproducible.** A universe seed and generation version must reproduce the same results. Generation changes require versioning rather than silently changing existing identities.
6. **Extensible, not overcommitted.** CORE may add more detailed astrophysics, geology, chemistry, biology, resources, and gameplay properties without replacing the Traveller baseline.
7. **No mandatory civilization.** Population, government, law level, technology level, starports, bases, trade classifications, and political data are not required fields on a natural world.

## 2. Generation layers

### 2.1 Universe and sector structure

Establish the spatial hierarchy and deterministic identity of generated regions:

- Universe
- Sector
- Subsector
- Hex / system location
- Star system

Traveller-style sector and subsector coordinates and system-presence procedures should be supported. System density, clusters, and empty regions may be exposed as explicit generation options, but defaults must not silently discard or replace the selected rules.

A system-presence result determines whether a system exists at a location. It does not by itself determine the number of planets or their social characteristics.

### 2.2 Traveller mainworld generation

For a system that has a Traveller Mainworld, generate the Traveller profile using the selected Traveller rules edition/profile.

The implementation must identify and version the chosen rules profile (for example, Classic Traveller or Mongoose Traveller 2e). Do not mix tables or DMs from different editions without explicitly identifying the hybrid.

The applicable mainworld procedure may include:

- Starport
- Size
- Atmosphere
- Hydrographics
- Population
- Government
- Law level
- Tech level
- Bases and applicable system/world classifications
- Trade classifications derived from the appropriate profile
- Travel zone, where applicable

Use the actual dice procedures and DMs from the selected rules profile. Store the roll results, modifiers, and rule-table identifiers so a generated result can be explained and audited. UWP is a formatted profile, not a substitute for the underlying structured data.

**Important:** The Mainworld procedure is not the complete astronomical system generator. It should not be treated as a specification for every planet, moon, belt, or other object in the system.

### 2.3 Natural stellar system generation

Generate the astronomical system independently of civilization.

Potential data includes:

- Primary star and any companion stars
- Stellar classification and physical properties
- Stellar multiplicity and component relationships
- Orbital architecture and stable orbital regions
- Planetary orbital positions and properties
- Gas giants
- Planetoid belts
- Moons and other natural satellites
- Asteroids, comets, debris, and other bodies where supported

Traveller-generated system features (such as gas giant or planetoid-belt presence) must be preserved. An extended generator may add detail and determine placement and properties, but must not silently contradict the source roll.

The extended system model must distinguish:
- A Traveller orbital/system feature result;
- A generated astronomical body;
- A body that is merely a possible or unresolved candidate.

Do not infer that the Mainworld is the only planet in the system. Do not assume that the Traveller system layout alone defines every additional body.

### 2.4 Physical world generation

Every generated natural world should be describable without requiring a civilization.

Traveller physical characteristics should be retained where applicable, including size, atmosphere, and hydrographics. CORE may extend these with:

- Radius, diameter, mass, density, and surface gravity
- Rotation period and axial tilt
- Orbital distance, period, eccentricity, inclination, and rotational state
- Atmospheric composition, pressure, and temperature
- Surface and subsurface composition
- Water/volatile inventory and distribution
- Climate and biome parameters
- Geological and tectonic activity
- Magnetic field and radiation environment
- Natural resources
- Biological potential and life state

Distinguish Traveller table values from CORE-derived estimates and simulated measurements. Record units, provenance, and confidence/estimation status.

A world with no atmosphere must not be assigned exposed surface liquid-water hydrographics as though it were an ordinary ocean world. Preserve any additional subsurface or volatile information in separate CORE fields.

### 2.5 Life and biology

Life is a separate natural-generation concern, not a synonym for civilization.

The model may eventually represent sterile worlds, prebiotic chemistry, microbial life, complex life, native intelligence, extinct life, and evidence of past biological activity. The initial generation scope should not require life to exist and should not imply a technological society from a life result.

### 2.6 Civilization and settlement (deferred)

The default Natural Universe profile does **not** generate established civilizations or settlements.

The following are optional civilization-layer data, not mandatory physical-world fields:

- Population
- Government
- Law level
- Technology level
- Starports and settlements
- Naval, Scout, Research, or other bases
- Trade codes and economic relationships
- Political affiliations and borders
- Interstellar infrastructure

These can be introduced later through an optional generation profile, mod, DLC, scenario, or player-created content. If enabled, they should attach to worlds and systems as a distinct layer.

Traveller's full UWP remains available when a Traveller-civilization profile is selected. In the default Natural Universe profile, use a physical-world profile and do not fabricate social UWP digits merely to fill a string.

## 3. Exploration and knowledge model

Store canonical generated reality separately from player knowledge.

For each discoverable property, the model should allow states such as:

- Unknown
- Suspected / inferred
- Detected
- Surveyed
- Confirmed

Knowledge may include an estimated value, uncertainty range, source, timestamp, and survey method. A distant telescope observation may reveal a candidate planet without revealing its exact atmosphere or composition. A probe or landing survey may refine those values.

The renderer and UI must not reveal unknown details merely because they exist in the underlying generated record. Debug/development tools may expose canonical data explicitly.

## 4. Shared data contracts

The intended conceptual relationships are:

```text
Universe
  └─ Sector
      └─ Subsector
          └─ Hex / System Location
              └─ Star System
                  ├─ Star Components
                  ├─ Orbital Architecture
                  ├─ System Features
                  ├─ Natural Bodies
                  │   ├─ Planets / Mainworld
                  │   ├─ Gas Giants
                  │   ├─ Planetoid Belts
                  │   ├─ Moons
                  │   └─ Other Bodies
                  └─ Optional Civilization Layer (disabled by default)

Natural Body
  ├─ Traveller Physical Profile (where applicable)
  ├─ CORE Physical Profile
  ├─ Optional Life/Biology Profile
  └─ Discovery / Knowledge State (per observer/player)
```

The system model is authoritative for parentage and astronomical relationships. A planetary environment receives its host star/system context from this model; it must not invent an unrelated sun or unrelated moons locally.

## 5. Workbench responsibilities

The development tools should be separate interfaces over shared generation services and data contracts.

1. **Universe Workbench:** universe seed/settings, sectors, subsectors, hexes, system presence, and deterministic regeneration.
2. **System Generation Workbench:** Traveller rule profile, roll-by-roll explanation, Mainworld profile, system-feature rolls, and extended natural-body generation.
3. **Celestial Visualization Workbench:** stars, orbital paths, planets, belts, moons, time acceleration, and selectable bodies. Visualization must consume generated system data.
4. **Planetary Environment Workbench:** surface environment and sky as observed from a selected body, using its actual host-star and system data.
5. **Exploration/Survey Workbench (later):** compare canonical generated facts with what an observer has discovered.

These are development surfaces, not separate competing generators. They must use the same versioned generation services and canonical records.

## 6. Legacy repository audit: confirmed observations

The following observations were confirmed by reading these files in `mudgw2/Core-Game`:

### `app/Modules/Universe/UniverseGenerator.php`

- Generates a deterministic universe record with constellation and system groupings.
- Creates system IDs and derived seeds.
- Assigns a coarse system classification (ordinary, binary, anomalous, nebula-adjacent).
- Assigns a primary star spectral letter from a simple deterministic selection.
- The inspected implementation does not implement the Traveller 1d6-per-hex system-presence procedure or a full stellar astrophysics model.
- Its current system grouping and density settings are CORE-specific behavior and should not be mistaken for Traveller sector-generation rules.

### `app/Modules/Universe/WorldGenerator.php`

- Generates a deterministic list of worlds for a system.
- Generates UWP-like fields including starport, size, atmosphere, hydrographics, population, government, law, and tech level.
- Generates coarse world types, estimated physical properties, and moons.
- The inspected values are derived from hash slices/modulo ranges, not an auditable Traveller 2d6 roll-and-DM sequence.
- It currently assigns social/civilization fields to generated worlds, including worlds that may be intended to be natural/uninhabited.
- It does not yet establish a fully detailed stellar/orbital model with physical star properties and complete orbital mechanics.

### `player/orbital-mechanics.js`

- Provides a presentation layout based on orbital slot order.
- Uses a geometric spacing curve and a simple angular-speed estimate.
- Current world data does not supply full eccentricity/inclination-based orbital mechanics to this helper.

### `player/system-view.js`

- Provides an existing Babylon.js system visualization with a central rendered star, generated worlds, orbital paths, and moon display.
- It is a useful behavioral/reference implementation, but it is not the Three.js renderer for CORE Game 3.
- Its displayed system layout is a visualization abstraction and should not be treated as authoritative astrophysical scale or complete simulation.

These findings are a source-code audit of the named files, not a claim that every legacy generation path or data file has been exhaustively reviewed.

## 7. Migration and implementation strategy

Do not replace existing generation wholesale. Proceed in controlled stages:

1. Inventory all legacy generators, rule tables, data schemas, consumers, and saved universe formats.
2. Identify the exact Traveller edition/rules profile represented by existing code and documentation.
3. Separate current CORE-specific deterministic generation from actual Traveller rule procedures.
4. Define versioned canonical schemas for universe, system, star, natural body, physical profile, and discovery state.
5. Implement and test Traveller dice/table procedures independently, with recorded rolls and DMs.
6. Generate a Mainworld and Traveller system features from those procedures.
7. Add extended natural-system generation without changing the Traveller results.
8. Build the Three.js celestial workbench against the shared system model.
9. Connect the planetary surface renderer to the same system model.
10. Add optional civilization generation only after the natural-universe foundation is stable.

Each stage needs deterministic fixtures, validation tests, and a visible workbench test case. A commit or successful build alone does not establish that a generated system renders or behaves correctly.

## 8. Acceptance criteria for the initial natural-universe foundation

- A seed regenerates the same universe and system data for a fixed generator/rules version.
- System presence and Traveller Mainworld generation use documented, testable rules and dice modifiers.
- Roll history is inspectable and reproducible.
- A Mainworld UWP is not confused with a complete system definition.
- Gas giant and planetoid-belt feature results are preserved in extended generation.
- Systems can contain multiple stars and natural bodies with explicit parent/orbit relationships.
- Every natural world can exist without a starport, population, government, law level, or tech level.
- No civilization is generated by default.
- Canonical generated facts are distinct from player-discovered facts.
- Planetary surface rendering obtains its star, moons, and other celestial context from the parent system model.
- Generation, simulation, and rendering remain separate responsibilities.

---

## 9. Authoritative Traveller rules profile

**Selected baseline: Mongoose Traveller 2e.**

All initial Traveller-based universe, system, and Mainworld generation procedures must follow Mongoose Traveller 2e. The implementation must record the exact rule/table reference and any dice modifiers used for each generated result. Do not silently mix procedures from Classic Traveller, Traveller 5, or other editions into the Mongoose 2e profile.

Other Traveller editions may be supported later as separate, explicitly identified rules profiles. CORE-specific astronomical and physical extensions must remain clearly labeled as CORE rules rather than being presented as Mongoose Traveller 2e rules.

Before implementing a table or procedure, verify its exact Mongoose Traveller 2e wording, dice, modifiers, and dependencies against an authorized rules reference. The architecture and data boundaries in this document are settled; detailed table implementation must be traceable to the selected edition.
