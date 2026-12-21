# Changelog

Record meaningful, user-visible or architectural changes. Do not use this file as a substitute for Git history.

## Unreleased

### Added
- Added a regression test enforcing that configured asset sources resolve inside the CORE 3.0 project directory.
- Added explicit avatar forward-axis normalization and regression tests.
- Added visible per-category asset counts, including candidate GLBs, to the workbench filters.

### Changed
- Restricted the approved avatar catalog to `public/assets/models/avatars/` instead of recursively scanning the entire models tree; object, equipment, and candidate assets now have separate source roots.
- The default runtime avatar is discovered only from approved avatar GLBs. Candidate models are no longer used as a default fallback, and startup reports a clear error when no approved avatar exists.
- Removed CORE 2.0 from the asset catalog and moved the default workbench avatar reference to the existing CORE 3.0 `Elf_Male.glb` candidate; approved avatar directory remains the destination for future promoted assets.
- Suppressed the browser's native context menu on the game canvas while retaining right-button camera interaction; the listener is removed during camera cleanup.
- Default and candidate avatar imports now correct +Z-authored models to the runtime's local -Z forward convention.

### Fixed
- Addressed the apparent reversed W/S locomotion caused by avatar forward orientation not matching the player controller's coordinate convention.
