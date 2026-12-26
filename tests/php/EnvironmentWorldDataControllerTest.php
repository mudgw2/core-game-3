<?php
declare(strict_types=1);

$moduleRoot = dirname(__DIR__, 2) . '/app/Modules/Universe/';
require_once $moduleRoot . 'UniverseGenerator.php';
require_once $moduleRoot . 'WorldGenerator.php';
require_once $moduleRoot . 'CelestialSystemGenerator.php';
require_once $moduleRoot . 'WorldEnvironmentProfile.php';
require_once $moduleRoot . 'PlanetaryEnvironmentBuilder.php';
require_once $moduleRoot . 'PlanetaryGeographyGenerator.php';
require_once $moduleRoot . 'PlanetaryTerrainGenerator.php';
require_once $moduleRoot . 'PlanetaryClimateGenerator.php';
require_once dirname(__DIR__, 2) . '/app/Http/EnvironmentWorldDataController.php';

function environmentWorldRequest(array $query): array
{
    $_GET = $query;
    http_response_code(200);
    ob_start();
    (new \Core\Http\EnvironmentWorldDataController())->show();
    $body = (string)ob_get_clean();
    return [http_response_code(), json_decode($body, true, 512, JSON_THROW_ON_ERROR)];
}

[$statusA, $first] = environmentWorldRequest(['seed' => '1337', 'system' => '1', 'world' => '1']);
[$statusB, $second] = environmentWorldRequest(['seed' => '1337', 'system' => '1', 'world' => '1']);
if ($statusA !== 200 || $statusB !== 200) throw new RuntimeException('Valid CORE world request did not return HTTP 200.');
if ($first !== $second) throw new RuntimeException('Identical CORE generation inputs did not return identical world data.');
if (($first['system']['id'] ?? '') !== 'sys_a3bde272508e8746') throw new RuntimeException('Universe 1337 System 01 no longer matches its fixed system identity fixture.');
if (($first['world']['moons'][0]['test_fixture'] ?? '') !== 'universe-1337-system-01') throw new RuntimeException('Universe 1337 System 01 World 01 is missing its controlled test moon fixture.');
if (!preg_match('/^WLD-[A-F0-9]{24}$/', $first['world']['seed'] ?? '')) throw new RuntimeException('World seed does not match the established CORE seed format.');
if (!preg_match('/^[ABCDEX][0-9A-F]{7}$/', $first['world']['uwp'] ?? '')) throw new RuntimeException('Generated UWP is not an eight-character hexadecimal profile.');
if (!isset($first['world']['physical']['radius_km'], $first['world']['moons']) || !is_array($first['world']['moons'])) {
    throw new RuntimeException('Legacy world physical estimates or moon records were not returned.');
}
$environment = $first['environment'];
if (($first['schema_version'] ?? 0) !== 3 || ($first['environment_contract']['version'] ?? 0) !== 1) {
    throw new RuntimeException('Environment endpoint did not return the canonical versioned contract.');
}
$contract = $first['environment_contract']['identity'] ?? [];
if (($contract['world_id'] ?? '') !== $first['world']['id']
    || ($contract['world_seed'] ?? '') !== $first['world']['seed']
    || ($contract['uwp'] ?? '') !== $first['world']['uwp']
    || ($contract['geography_fingerprint'] ?? '') !== ($first['geography']['generation_fingerprint'] ?? '')
    || ($contract['terrain_seed'] ?? '') !== ($first['terrain']['world']['terrain_seed'] ?? '')
) {
    throw new RuntimeException('Canonical environment contract identity does not match its generated sections.');
}
if (!$environment['surface_water_allowed'] && (float)$environment['surface_hydrographics_fraction'] !== 0.0) throw new RuntimeException('Disallowed surface water has a non-zero hydrographics fraction.');
if ($environment['ordinary_vegetation_allowed'] && ($environment['atmosphere_code'] < 4 || $environment['atmosphere_code'] > 9 || $environment['hydrographics_code'] < 1)) throw new RuntimeException('Ordinary vegetation eligibility violates CORE UWP rules.');
foreach (['geography', 'terrain', 'climate'] as $section) {
    if (!isset($first[$section]) || !is_array($first[$section])) throw new RuntimeException('Authoritative ' . $section . ' data was not returned.');
}
if (($first['geography']['world']['seed'] ?? '') !== $first['world']['seed']) throw new RuntimeException('Geography seed does not match the authoritative world seed.');
if (($first['terrain']['world']['terrain_seed'] ?? '') !== hash('sha256', "CORE-PLANETARY-TERRAIN-V1\n" . $first['world']['seed'] . "\n" . $first['world']['id'])) throw new RuntimeException('Terrain seed does not match the established CORE derivation.');
if (($first['climate']['world']['seed'] ?? '') !== $first['world']['seed']) throw new RuntimeException('Climate seed does not match the authoritative world seed.');
if (($first['geography']['map']['hex_count'] ?? 0) !== 320) throw new RuntimeException('Default authoritative geography map dimensions are incorrect.');

[$invalidStatus, $invalid] = environmentWorldRequest(['seed' => ' ', 'system' => '1', 'world' => '1']);
if ($invalidStatus !== 400 || !isset($invalid['error'])) throw new RuntimeException('Invalid seed was not rejected with a JSON error.');

[$corrosiveStatus, $corrosive] = environmentWorldRequest([
    'seed' => '1337', 'system' => '1', 'world' => '1', 'uwp' => 'B9B40000', 'climate' => 'arid'
]);
if ($corrosiveStatus !== 200) throw new RuntimeException('Canonical corrosive-world test profile failed.');
if (($corrosive['world']['uwp'] ?? '') !== 'B9B40000'
    || ($corrosive['environment']['atmosphere_code'] ?? -1) !== 11
    || ($corrosive['environment']['hydrographics_code'] ?? -1) !== 4
    || ($corrosive['terrain']['generator']['parameters']['atmosphere_code'] ?? -1) !== 11
    || abs((float)($corrosive['terrain']['generator']['parameters']['hydrographics_fraction'] ?? -1) - 0.4) > 0.000001
    || abs((float)($corrosive['climate']['parameters']['mean_surface_temperature_c'] ?? -999) - 26.0) > 0.000001
) {
    throw new RuntimeException('Canonical environment sections do not agree on the corrosive UWP or climate override.');
}
if (($corrosive['environment_contract']['fingerprint'] ?? '') === ($first['environment_contract']['fingerprint'] ?? '')) {
    throw new RuntimeException('Different UWP/climate inputs produced the same environment contract fingerprint.');
}

// A fully oceanic UWP keeps its global hydrographics value while receiving
// a real starter island in the authoritative geography map.
[$islandStatus, $island] = environmentWorldRequest([
    'seed' => '1337', 'system' => '15', 'world' => '6', 'uwp' => 'DADA79A9'
]);
$islandHexes = $island['geography']['map']['hexes'] ?? [];
$islandLand = array_values(array_filter($islandHexes, static fn(array $hex): bool => ($hex['water'] ?? true) === false));
if ($islandStatus !== 200
    || ($island['environment']['hydrographics_code'] ?? -1) !== 10
    || abs((float)($island['geography']['global_surface']['hydrographics_fraction'] ?? 0) - 1.0) > 0.000001
    || ($island['geography']['starting_region']['model'] ?? '') !== 'canonical_seeded_starter_island_v1'
    || count($islandLand) === 0
    || count($islandHexes) !== 320
    || ($island['geography']['map']['water_hex_count'] ?? 320) >= 320
) {
    throw new RuntimeException('Fully oceanic world did not receive canonical starter-island geography while preserving global hydrographics.');
}
foreach ($islandLand as $hex) {
    if (($hex['starter_island'] ?? false) !== true || !in_array('starter_island', $hex['features'] ?? [], true)) {
        throw new RuntimeException('Starter island land hex is missing its canonical feature marker.');
    }
}

http_response_code(200);
echo "EnvironmentWorldDataControllerTest passed.\n";
