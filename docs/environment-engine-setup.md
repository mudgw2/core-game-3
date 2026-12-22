# CORE Environment Engine Setup

The environment workbench uses a local, version-pinned JavaScript engine stack:

- Node.js 22.x and npm — build tooling on the Ubuntu host
- Three.js 0.188.0 — rendering, terrain geometry, lighting and effects
- Rapier 3D 0.21.0 — physics runtime
- Vite 8.4.5 — bundles browser code into static assets

Apache/PHP remains the application server. Node.js is used only to install dependencies and build the static browser bundle; it does not run a web server or need to remain running.

The browser does not load Three.js or Rapier from a public CDN. Vite bundles both into files served by Apache.

## Install the required software and build

On the Ubuntu Apache server, open a terminal and change to the CORE project directory. Then run:

```bash
bash tools/setup/install-environment.sh
```

The script:
1. Installs Node.js 22.x and npm using the official NodeSource Ubuntu repository.
2. Installs the exact project dependencies from `package.json`.
3. Builds the environment browser bundle.
4. Verifies that the expected bundle was created.

The script uses sudo when needed for operating-system package installation. Run it as a user with sudo access, or as root.

The generated bundle is:

`public/assets/build/environment/environment.js`

Then open:

`http://192.168.1.80/core-game-3/dev/environment/`

If the page was already open, perform a hard refresh (Ctrl+F5).

## After pulling future environment changes

When a change affects environment JavaScript or its dependencies, run from the project root on Ubuntu:

```bash
npm install
npm run build
```

If a committed `package-lock.json` is present, use `npm ci` instead of `npm install` for reproducible clean installs.

The generated `node_modules` and build directory are intentionally ignored by Git. Apache serves the generated static bundle; Node.js is not part of the live request path.

## Runtime inspection

Open the browser developer console and inspect:

```javascript
CORE_ENVIRONMENT.getDiagnostics()
CORE_ENVIRONMENT.physics.getStatus()
```

The first reports the Three.js renderer counters and physics initialization state. The second reports the Rapier world body/collider counts and fixed timestep.

This stage initializes the engine and an empty physics world. Terrain collision, dynamic bodies, water, vegetation and gameplay mechanics are separate follow-on systems; they are not implied to be implemented by merely loading Rapier.
