<?php
declare(strict_types=1);

$moduleRoot = dirname(__DIR__, 2) . '/app/Modules/Universe/';
require_once $moduleRoot . 'WorldEnvironmentProfile.php';
require_once $moduleRoot . 'PlanetaryGeographyGenerator.php';
require_once $moduleRoot . 'PlanetaryTerrainGenerator.php';
require_once $moduleRoot . 'PlanetaryClimateGenerator.php';

use Core\Modules\Universe\PlanetaryClimateGenerator;
use Core\Modules\Universe\PlanetaryGeographyGenerator;
use Core\Modules\Universe\PlanetaryTerrainGenerator;
use Core\Modules\Universe\WorldEnvironmentProfile;

$world = [
    'id' => 'wld_fixture_ocean_01',
    'seed' => 'WLD-0123456789ABCDEF01234567',
    'type' => 'ocean',
    'uwp' => 'B59A31F0',
    'starport' => 'B',
    'size' => 5,
    'atmosphere' => 9,
    'hydrographics' => 10,
    'population' => 3,
    'physical' => ['axial_tilt_degrees' => 18.5],
];

$profile = WorldEnvironmentProfile::fromWorld($world);
if ($profile['atmosphere_code'] !== 9 || $profile['hydrographics_code'] !== 10) {
    throw new RuntimeException('UWP environmental profile did not decode B59A31F0 correctly.');
}
if (!$profile['surface_water_allowed'] || !$profile['ordinary_vegetation_allowed']) {
    throw new RuntimeException('Ocean fixture did not receive its expected environmental eligibility.');
}

$geographyGenerator = new PlanetaryGeographyGenerator();
$geographyA = $geographyGenerator->generate($world);
$geographyB = $geographyGenerator->generate($world);
if ($geographyA !== $geographyB) {
    throw new RuntimeException('Planetary geography is not deterministic for identical world inputs.');
}
if (($geographyA['map']['hex_count'] ?? 0) !== 320 || count($geographyA['map']['hexes'] ?? []) !== 320) {
    throw new RuntimeException('Default planetary geography dimensions are incorrect.');
}
if (($geographyA['map']['water_hex_count'] ?? 0) !== 320) {
    throw new RuntimeException('A 10/10 hydrographics world did not receive a fully water-covered geography baseline.');
}
if (($geographyA['world']['seed'] ?? '') !== $world['seed']) {
    throw new RuntimeException('Geography did not preserve the authoritative world seed.');
}

$terrainGenerator = new PlanetaryTerrainGenerator();
$terrainA = $terrainGenerator->generate($world, $geographyA);
$terrainB = $terrainGenerator->generate($world, $geographyA);
if ($terrainA !== $terrainB) {
    throw new RuntimeException('Planetary terrain definition is not deterministic.');
}
if (($terrainA['world']['terrain_seed'] ?? '') !== hash('sha256', "CORE-PLANETARY-TERRAIN-V1\n" . $world['seed'] . "\n" . $world['id'])) {
    throw new RuntimeException('Terrain seed does not match the established CORE derivation.');
}
if (($terrainA['generator']['parameters']['spawn_land']['model'] ?? '') !== 'generated_starter_island') {
    throw new RuntimeException('Fully hydrographic world is missing the legacy deterministic starter-island definition.');
}

$climateGenerator = new PlanetaryClimateGenerator();
$climateA = $climateGenerator->generate($world, $geographyA);
$climateB = $climateGenerator->generate($world, $geographyA);
if ($climateA !== $climateB) {
    throw new RuntimeException('Planetary climate baseline is not deterministic.');
}
if (($climateA['parameters']['hydrographics_fraction'] ?? null) !== 1.0) {
    throw new RuntimeException('Climate baseline did not use the shared UWP hydrographics profile.');
}
if (($climateA['parameters']['axial_tilt_degrees'] ?? null) !== 18.5) {
    throw new RuntimeException('Climate baseline did not preserve the world axial tilt input.');
}

echo "PlanetaryGenerationTest passed.\n";
