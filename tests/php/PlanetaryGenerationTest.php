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
$islandLand = array_values(array_filter($geographyA['map']['hexes'], static fn(array $hex): bool => ($hex['water'] ?? true) === false));
if (($geographyA['starting_region']['model'] ?? '') !== 'canonical_seeded_starter_island_v1'
    || (float)($geographyA['global_surface']['hydrographics_fraction'] ?? 0) !== 1.0
    || count($islandLand) === 0
    || ($geographyA['map']['water_hex_count'] ?? 320) >= 320) {
    throw new RuntimeException('Ocean world did not preserve global hydrographics and generate a canonical starter island.');
}
foreach ($islandLand as $hex) {
    if (($hex['starter_island'] ?? false) !== true || !in_array('starter_island', $hex['features'] ?? [], true)) {
        throw new RuntimeException('Ocean world land is missing its canonical starter-island marker.');
    }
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
if (($terrainA['generator']['parameters']['algorithm'] ?? '') !== 'core_spherical_tectonic_biome_v4'
    || ($terrainA['generator']['parameters']['biome_model'] ?? '') !== 'latitude_moisture_elevation_v1') {
    throw new RuntimeException('Terrain generator did not emit the v4 tectonic and biome model.');
}
if (!isset($geographyA['map']['geographic_anchor']['latitude'], $geographyA['map']['geographic_anchor']['longitude'])
    || !isset($geographyA['map']['hexes'][0]['latitude'], $geographyA['map']['hexes'][0]['longitude'])) {
    throw new RuntimeException('Canonical geography hexes are not anchored to planetary coordinates.');
}
if (!empty($terrainA['generator']['parameters']['spawn_land'])) {
    throw new RuntimeException('Terrain must not override canonical geography with a renderer-only starter island.');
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
