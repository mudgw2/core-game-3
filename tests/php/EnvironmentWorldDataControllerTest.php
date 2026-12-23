<?php
declare(strict_types=1);

$moduleRoot = dirname(__DIR__, 2) . '/app/Modules/Universe/';
require_once $moduleRoot . 'UniverseGenerator.php';
require_once $moduleRoot . 'WorldGenerator.php';
require_once $moduleRoot . 'WorldEnvironmentProfile.php';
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

http_response_code(200);
echo "EnvironmentWorldDataControllerTest passed.\n";
