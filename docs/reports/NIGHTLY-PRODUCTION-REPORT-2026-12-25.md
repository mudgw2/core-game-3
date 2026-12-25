# CORE Game — Nightly Production Report
**Report date:** 2026-12-25  
**Review branch:** `feature/environment-dev-planet-chunk-cache`  
**Review focus:** Universe, constellation, star-system, planetary-world generation, celestial visualization, and planetary environment pipeline  
**Assessment:** Development workbench foundation; not production-ready as a unified universe simulation

---

## 1. Executive summary

The current codebase has a meaningful foundation for deterministic natural-world generation and Three.js development visualization. The planetary environment renderer has the most mature implementation: server-derived world inputs, deterministic terrain sampling, streamed near-field chunks, distant horizon LOD, local IndexedDB chunk reuse, atmosphere-aware sky rendering, and performance instrumentation.

The celestial workbench now produces a useful visual prototype of stars, planets, moons, belts, and orbital motion. The latest UI adjustments reduce label prominence, widen orbital spacing, and align the displayed orbital paths with the planet motion equations.

However, the current implementation is still several separate prototypes rather than one authoritative universe model. The most important architectural gap is that the celestial-system generator and the planetary-environment data endpoint do not consume one shared canonical system/world record. Universe and constellation records are regenerated from a seed on request and are not persisted as canonical records. The celestial workbench also still opens directly on a numbered system rather than following the agreed Universe → Constellation → System selection hierarchy.

The natural-system generator explicitly identifies itself as a CORE approximation and states that Mongoose Traveller 2e procedures have not yet been applied. The older world generator still assigns social/UWP fields during natural world generation. Those are known design gaps, not hidden implementation details, and should be addressed before treating generated worlds as strictly natural-only.

**Overall conclusion:** keep the current tools as development workbenches. Do not yet treat their outputs as a unified, persistent, Traveller-compliant production universe.

---

## 2. Review scope and evidence

Reviewed the current branch versions of the following implementation areas:

- PHP front controller and routing: `index.php`, `app/Core/Bootstrap.php`
- Universe and world generation: `UniverseGenerator.php`, `WorldGenerator.php`
- Natural star-system generation: `CelestialSystemGenerator.php`, `CelestialSystemController.php`
- Planet environment API and profiles: `EnvironmentWorldDataController.php`, `WorldEnvironmentProfile.php`
- Planetary generation: `PlanetaryGeographyGenerator.php`, `PlanetaryTerrainGenerator.php`, `PlanetaryClimateGenerator.php`
- Celestial UI and renderer: `celestial-dev.php`, `CelestialBootstrap.js`, `celestial-dev.css`
- Environment UI and renderer: `environment-dev.php`, `EnvironmentBootstrap.js`, `EnvironmentRuntime.js`, `SphericalTerrain.js`, `EnvironmentChunkCache.js`
- Vite build configuration and `package.json`
- Test runner and relevant PHP/JavaScript tests

This was a source review through the current GitHub branch. It was **not** a local execution, production-server inspection, complete line-by-line audit of unrelated avatar/model tooling, or visual browser QA. No build or test command was run as part of this report. Findings below distinguish inspected code behavior from items that still require runtime verification.

---

## 3. Current architecture

### Request and routing layer

The application uses a PHP front controller. `index.php` loads the controllers and generation modules, then delegates request handling to `Core\\Core\\Bootstrap`. The bootstrap resolves the application route and currently exposes:

- `/dev/celestial` — celestial workbench
- `/celestial-system.php` — generated natural-system JSON
- `/dev/environment` — planetary environment workbench
- `/environment-world.php` — generated world/environment JSON
- `/water-config.php` — water material configuration

The routing is explicit and easy to trace. The cost is that new modules/controllers must be manually included and routed, so route and include lists need to remain synchronized.

### Universe and constellation generation

`UniverseGenerator` creates deterministic universe, constellation, and system identities from a seed. It returns both a constellation-grouped hierarchy and a flat system index for compatibility. System and constellation coordinates are currently deterministic 2D values, and constellation membership is generated as a grouping layer.

This is a useful foundation for the agreed hierarchy, but it is not yet a persistent canonical universe database. Calling the generator again reconstructs the records. There is no saved universe/constellation record lifecycle, no explicit discovery state, and no shared spatial sky model yet.

### Natural star-system generation

`CelestialSystemGenerator` uses the universe generator to identify a system, then adds approximate stellar properties, planets, moons, orbital periods, eccentricity, inclination, Hill-sphere estimates, a frost-line estimate, and optional planetoid belts.

The model is deterministic and versioned (`CORE-NATURAL-SYSTEM-0.2.0`). It intentionally avoids adding a civilization layer. Its own rules-profile field correctly says Mongoose Traveller 2e procedures have not yet been applied.

The model is an approximation, not a full astrophysical formation/simulation system. It currently assumes main-sequence primary stars, uses anchor-based stellar properties, a simplified frost-line/formation model, and does not model binary stability zones, resonances, migration, or N-body interactions. Visual sizes and distances are compressed.

### Planetary environment generation

`EnvironmentWorldDataController` currently follows a different path:

1. Generate a universe with `UniverseGenerator`.
2. Select a system from that universe.
3. Generate its worlds with `WorldGenerator`.
4. Apply optional test UWP/climate overrides.
5. Generate geography, terrain parameters, and a climate baseline.
6. Return the combined data to the browser.

This means the environment workbench is not currently rendering a planet record taken from `CelestialSystemGenerator`. It uses the separate `WorldGenerator` output. The browser environment receives universe/system/world identifiers, but the actual planetary world data is not yet a child record of the natural-system body model shown in the celestial workbench.

### Three.js environment renderer

The environment renderer has the strongest engineering foundation of the reviewed systems:

- The server supplies the terrain seed and resolved generation parameters.
- Terrain samples use absolute world coordinates, supporting matching shared chunk edges.
- Near terrain streams in a 7×7 window of 1,200 m chunks (8.4 km across).
- The current terrain grid uses 108 base segments, with additional coastal refinement.
- Distant terrain is represented by six LOD horizon rings extending to 160 km.
- Streaming is demand-driven; chunk restoration/creation and distant-ring work are spread across frames.
- Performance telemetry reports frame timing, draw calls, triangles, memory, and streaming work.
- Atmosphere and sky behavior use the selected UWP atmosphere code.
- World moons are rendered from the world generator's moon records.

The terrain generator is large and complex (over 1,300 lines). It now owns terrain sampling, water clipping, chunk streaming, LOD, cache restoration, and resource cleanup. This is workable for the current prototype, but it is a concentration of responsibilities and deserves focused regression testing as it grows.

### Local chunk cache

`EnvironmentChunkCache` stores generated chunk geometry in browser IndexedDB. The cache identity includes planet/world identity and seed; the variant includes terrain generator version, UWP, detail, segment count, chunk width, biome profile, and climate mean temperature. This is a good start at avoiding stale geometry after meaningful generation changes.

The cache is local to the browser/device. It is not canonical server persistence and does not replace the future requirement to persist generated universe/system/world records. Cache reads/writes fail gracefully into normal generation, and the streaming layer limits concurrent reads and restores at most one cached chunk per frame.

### Celestial Three.js renderer

The celestial renderer draws a seeded background starfield, primary and companion stars, planets, moons, planetoid belts, labels, and orbital paths. It includes picking, inventory selection, play/pause, accelerated time, reset, and camera controls.

The latest source reflects the requested smaller black-backed borderless labels and wider orbital spacing. The path equations use eccentric anomaly and inclination consistently with the animated planet positions.

One remaining concern is the recent orphan-orbit guard: the condition checking that a planet is in its group and that group is in the root is evaluated immediately after those objects are added. Under the current construction flow it is effectively always true. It confirms construction order, but it does not independently verify visibility, successful rendering, or that an orbit path corresponds to a body that remains visible. All generated planets still receive orbit paths. If empty-looking rings remain in browser testing, this guard should not be treated as a complete fix.

---

## 4. Findings and priorities

### P0 — Establish one canonical generated-data hierarchy

**Finding:** Universe, constellation, natural system, world, and environment data are not yet one persisted/shared model.

- The celestial endpoint builds natural systems using `CelestialSystemGenerator`.
- The environment endpoint builds worlds using `WorldGenerator`.
- The environment renderer does not consume the actual celestial-system body record.
- Universe/constellation/system records are regenerated from seed rather than loaded from canonical persistent records.
- Planetary night skies use a local procedural starfield; they do not yet project the same canonical constellation stars and spatial relationships from the selected planet.

**Required direction:** establish versioned canonical universe and constellation records, then persistent system records under them. System bodies should be the authoritative parents of planetary environment records. Both workbenches and future planetary sky projection should read the same data. Keep generation, simulation, and rendering separate.

### P0 — Implement the agreed Celestial Workbench entry hierarchy

**Finding:** the current UI is a system laboratory with a system-number field. It displays universe/constellation/system labels after generation, but does not begin at Universe or let the user select a constellation and then a system.

**Required direction:**
1. Universe overview lists the universe's constellations.
2. Selecting a constellation lists its systems.
3. Selecting a system opens the existing detailed system visualization.

Universe and constellation configuration should live at their respective levels and feed downstream generation. Do not solve this as navigation alone; those levels must reference the same canonical records used by the planet sky.

### P1 — Separate natural planetary existence from civilization

**Finding:** `WorldGenerator` currently generates population, government, law, tech, and starport fields as part of every world profile. Population may be non-zero without a separately selected civilization-generation step. In addition, `PlanetaryGeographyGenerator` can create a spaceport whenever the generated starport code is A–E, even if population is zero.

This conflicts with the design requirement that a planet's existence must not imply civilization.

**Required direction:** make physical/natural world generation independent. Add a separately selectable civilization layer, disabled by default. Population centers, settlements, political structures, and inhabited starports should only be generated when that layer is explicitly enabled. A natural-world record should remain valid without social fields.

### P1 — Apply Mongoose Traveller 2e through an auditable rules profile

**Finding:** the natural-system generator explicitly marks Traveller procedures as not applied. `UniverseGenerator` and `WorldGenerator` use deterministic hash-derived values/modulo ranges rather than auditable Traveller dice procedures and DMs.

**Required direction:** add a named Mongoose Traveller 2e rules profile with explicit roll procedures, tables, DMs, and recorded roll results. Keep CORE astrophysical extensions separate and versioned. Do not silently label hash-derived approximations as Traveller generation.

### P1 — Resolve universe settings probability semantics

**Finding:** universe settings validate each rate independently from 0–100, but do not validate the combined anomaly, nebula, and binary rates. If their sum exceeds 100, later categories become unreachable or heavily distorted.

**Required direction:** define whether these are mutually exclusive percentages, weighted probabilities, or independent feature chances. Validate or normalize settings accordingly, and add tests for boundary combinations.

### P1 — Complete celestial body picking and orbit validation

**Findings:**
- The primary star is created by `addStar`, but that function does not register its mesh through the same pickable-body path used for planets, moons, and the companion star. The primary star is selected initially and can be selected through the inventory, but viewport picking should be verified.
- The recent orbit guard is effectively tautological immediately after insertion. It does not establish a stronger invariant that every visible path has a corresponding visible/pickable body.
- There is no dedicated automated test for celestial renderer path/body correspondence.

**Required direction:** keep a body-to-orbit registry keyed by body ID; create path and body from the same validated record; remove/dispose the path when its body is removed or not rendered. Add renderer-level tests where practical, then verify in the browser.

### P1 — Connect planetary climate to actual system physics

**Finding:** the climate module is currently a deterministic baseline. Its mean temperature is derived from a hash range, while the celestial model already has stellar luminosity and orbital distance estimates. The environment endpoint does not pass those actual stellar/orbital inputs into climate generation.

**Required direction:** once the canonical system model is shared, calculate a physically informed baseline from stellar luminosity, orbital distance, albedo, atmosphere, rotation, and axial tilt. Keep the current climate presets as explicit development overrides, not natural-world truth.

### P2 — Manage terrain renderer complexity and memory/performance risk

**Finding:** `SphericalTerrain.js` now handles many substantial responsibilities and can refine coastal chunks to three times the base segment count while separately generating water geometry. The environment runtime creates a reflection cube target and multiple large sky/terrain resources. Instrumentation is present, but this review did not measure actual frame rate or memory on the target machine.

**Required direction:**
- Keep near-camera chunks higher priority than background/horizon work.
- Preserve frame-budgeted streaming and the existing cache key versioning.
- Profile coastal and high-detail worlds separately.
- Add cache quota/eviction policy and cache schema migration strategy before the browser cache grows significantly.
- Consider splitting terrain sampling, water mesh generation, chunk cache, and LOD streaming into focused modules after behavior stabilizes.

### P2 — Expand test coverage around current integration seams

The custom `tests/run.php` runner includes PHP syntax checks, PHP generation/controller tests, selected JavaScript unit tests, and JavaScript syntax checks. The reviewed terrain tests cover deterministic terrain, seed variation, UWP consistency, water coverage, starting-region balance, chunk edges, and streaming metrics.

Gaps:
- No direct tests establish that environment worlds are derived from the same celestial body records shown in the system view.
- No tests establish persisted universe/constellation identity or discovery state.
- No dedicated celestial renderer test checks body/path correspondence or pointer picking.
- The runner's JavaScript syntax list includes the main celestial and terrain modules but should be reviewed to ensure newer bootstrap/cache modules are also checked.
- The current tests were inspected but were not executed during this review.

---

## 5. Production-readiness assessment

| Area | Current assessment | Reason |
|---|---|---|
| PHP routing/API foundation | Development-ready | Explicit routes and JSON controllers are present. |
| Deterministic universe grouping | Prototype foundation | Seeded IDs and constellation grouping exist; no canonical persistence. |
| Traveller 2e system/world generation | Not implemented yet | Current system profile explicitly says Traveller procedures are not applied. |
| Natural star-system model | Prototype | Useful approximate stellar/orbital data; simplified physics. |
| Civilization separation | Needs correction | Social fields and potential population/spaceport data are generated in the world path. |
| Celestial visualization | Development-ready prototype | Core visualization and controls exist; hierarchy and path validation remain incomplete. |
| Planet environment generation | Strong prototype foundation | Deterministic geography/terrain/climate inputs exist, but climate/system linkage is incomplete. |
| Terrain streaming/cache | Strong prototype foundation | Near chunks, LOD, IndexedDB, and telemetry exist; target-hardware profiling remains. |
| Shared planetary night sky | Not implemented | Current starfield is decorative/procedural rather than canonical universe projection. |
| Automated verification | Partial | Test coverage exists, but this review did not execute it and integration gaps remain. |

---

## 6. Recommended next-session sequence

1. **Freeze the current visual prototype** unless a reproducible rendering defect is found. Avoid further cosmetic patches while foundational data architecture is unresolved.
2. Design the canonical persisted schema for Universe → Constellation → Star System → Star Components / Orbital Architecture / Natural Bodies.
3. Make the celestial workbench begin at Universe, then constellation, then system, using those canonical records.
4. Refactor world generation so natural physical properties are generated without population/civilization assumptions.
5. Link the environment endpoint to a selected canonical natural body rather than independently regenerating a parallel world.
6. Implement Traveller 2e as an explicit, auditable rules profile and preserve CORE physical extensions as a separate layer.
7. Feed canonical constellation/star coordinates into planetary sky projection.
8. Add integration tests for deterministic identity, parent/child links, optional civilization, and system-to-environment consistency.
9. Run `npm run build` and `php tests/run.php` on the project server, then perform browser verification and record measured performance.

### Suggested acceptance criteria

- The same universe seed + generator/rules versions resolve to the same canonical universe and constellation IDs.
- Selecting a constellation only shows systems belonging to that constellation.
- Selecting a system opens the exact persisted system record used by the environment workbench.
- A natural world can exist with no population, government, law, tech, starport, settlement, or other civilization fields.
- Traveller-derived values have a traceable roll/table/DM history.
- A planet's night sky projects the canonical stars/constellations from its system/universe position.
- Terrain cache invalidates whenever any generation input that changes geometry changes.
- No orbit path exists without a registered rendered body, and the renderer test verifies this relationship.
- Build, PHP tests, JavaScript tests, and browser checks are recorded as pass/fail rather than assumed.

---

## 7. Verification status and handoff

- Source review completed for the active universe/celestial/environment pipeline and its direct routing/build/test integration points.
- No application source code was changed by this report.
- No build was run.
- No PHP or JavaScript test suite was run.
- No production-server or browser visual verification was run.
- The celestial workbench's current visual state should be treated as the stopping point for this session, not as evidence that the full universe pipeline is complete.

**Handoff note:** resume with canonical universe/constellation/system data architecture and the Universe → Constellation → System workbench hierarchy. Preserve the current celestial visualization as the detailed-system view, and do not independently generate planetary night-sky constellations.
