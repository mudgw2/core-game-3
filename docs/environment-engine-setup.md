# CORE Planetary Renderer Prototype

The environment development page has been cleared of the previous Three.js planetary renderer. The new prototype is being prepared around this division of responsibility:

- CORE PHP generation remains authoritative for universe, system, world identity, UWP, geography, climate and terrain-generation parameters.
- CesiumJS will own the planetary globe, terrain rendering, terrain tile LOD, streaming and planetary camera.
- Three.js will be retained for game-specific 3D content only where needed after the Cesium foundation is proven.
- Water is intentionally excluded from the initial renderer prototype and will be revisited independently.

## Current staging state

The page at /dev/environment/ currently resolves and validates the canonical CORE world-data contract, but does not initialize a 3D renderer. The viewport is intentionally empty. This isolates data generation from the next rendering implementation.

The retired Three.js terrain renderer, water editor and chunk cache have been removed from the environment entry point and source tree. The old browser IndexedDB terrain cache is cleared when the staging page loads. Canonical PHP world generation and its JSON endpoint are preserved.

## Build

On the Ubuntu Apache host, from the project root:

    npm install
    npm run build

The environment build now emits public/assets/build/environment/planetary-prototype.js, rather than the retired environment.js, so a stale previous bundle cannot be mistaken for the new prototype.

## Test fixture

    URL:    /dev/environment/?seed=1337&system=13&world=2
    Seed:   1337
    System: 13
    World:  2

The next implementation stage will add CesiumJS and a minimal ellipsoid/globe test before introducing custom procedural terrain. No water, weather, vegetation, physics, character or gameplay rendering is part of this cleared staging slice.
