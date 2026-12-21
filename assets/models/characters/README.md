# Required character asset

Place the original CORE humanoid model at:

`assets/models/characters/core-humanoid.glb`

The candidate source asset inspected in the CORE 2.0 repository is:

- Repository: `mudgw2/Core-Game`
- Source path: `assets/models/characters/core-humanoid.glb`
- Size: 12,772,452 bytes
- Git blob: `e577bf023b3c0bb66683caa187f61bd25c88b53b`

Copy the binary unchanged from the CORE 2.0 working checkout into this directory. Do not export, convert, rename internal nodes, or rescale it for this proof. The M1 page loads it directly with Three.js GLTFLoader.

The binary is not copied automatically by this patch. M1 cannot be runtime-verified until this file is present and the page is served over HTTP.
