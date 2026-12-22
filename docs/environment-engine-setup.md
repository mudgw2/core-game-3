# CORE Environment Engine Setup

The environment workbench uses a local, version-pinned JavaScript engine stack:

- Three.js 0.188.0 (rendering, terrain geometry, lighting and effects)
- Rapier 3D 0.21.0 (physics runtime, initialized independently from rendering)
- Vite 8.4.5 (development build tool only; Apache/PHP remains the application server)

The browser does not load Three.js or Rapier from a public CDN. Vite bundles both into a static file served by Apache.

## Requirements

- Node.js 20.19+ or 22.12+
- npm (included with Node.js)
- Existing PHP 8.2 / Apache setup

## First-time installation

From the repository root on the Windows development machine:

```powershell
cd "\\192.168.1.80\www\core-game-3"
node --version
npm --version
npm install
npm run build
```

The build creates:

`public/assets/build/environment/environment.js`

Then open:

`http://192.168.1.80/core-game-3/dev/environment/`

If the page was already open, perform a hard refresh (Ctrl+F5).

## After pulling future environment changes

When a change affects environment JavaScript or its dependencies, run:

```powershell
npm install
npm run build
```

The generated build directory and `node_modules` are intentionally ignored by Git. Build on the machine that serves the application, or build on the development workstation when it writes to the shared Apache document root.

## Runtime inspection

Open the browser developer console and inspect:

```javascript
CORE_ENVIRONMENT.getDiagnostics()
CORE_ENVIRONMENT.physics.getStatus()
```

The first reports the Three.js renderer counters and physics initialization state. The second reports the Rapier world body/collider counts and fixed timestep.

This stage initializes the engine and an empty physics world. Terrain collision, dynamic bodies, water, vegetation and gameplay mechanics are separate follow-on systems; they are not implied to be implemented by merely loading Rapier.
