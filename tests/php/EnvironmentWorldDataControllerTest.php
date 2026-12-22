<?php
declare(strict_types=1);

require_once dirname(__DIR__, 2) . '/app/Http/EnvironmentWorldDataController.php';

use Core\Http\EnvironmentWorldDataController;

function environmentWorldRequest(array $query): array
{
    $_GET = $query;
    ob_start();
    (new \\Core\\Http\\EnvironmentWorldDataController())->show();
    $body = (string)ob_get_clean();
    return [http_response_code(), json_decode($body, true, 512, JSON_THROW_ON_ERROR)];
}

[$statusA, $first] = environmentWorldRequest(['seed' => '1337', 'system' => '1', 'world' => '1']);
[$statusB, $second] = environmentWorldRequest(['seed' => '1337', 'system' => '1', 'world' => '1']);
if ($statusA !== 200 || $statusB !== 200) throw new RuntimeException('Valid CORE world request did not return HTTP 200.');
if ($first !== $second) throw new RuntimeException('Identical CORE generation inputs did not return identical world data.');
if (!preg_match('/^WLD-[A-F0-9]{24}$/', $first['world']['seed'] ?? '')) throw new RuntimeException('World seed does not match the established CORE seed format.');
if (!preg_match('/^[ABCDEX][0-9A-F]{7}$/', $first['world']['uwp'] ?? '')) throw new RuntimeException('Generated UWP is not an eight-character hexadecimal profile.');
$environment = $first['environment'];
if (!$environment['surface_water_allowed'] && (float)$environment['surface_hydrographics_fraction'] !== 0.0) throw new RuntimeException('Disallowed surface water has a non-zero hydrographics fraction.');
if ($environment['ordinary_vegetation_allowed'] && ($environment['atmosphere_code'] < 4 || $environment['atmosphere_code'] > 9 || $environment['hydrographics_code'] < 1)) throw new RuntimeException('Ordinary vegetation eligibility violates CORE UWP rules.');

[$invalidStatus, $invalid] = environmentWorldRequest(['seed' => ' ', 'system' => '1', 'world' => '1']);
if ($invalidStatus !== 400 || !isset($invalid['error'])) throw new RuntimeException('Invalid seed was not rejected with a JSON error.');

http_response_code(200);
echo "EnvironmentWorldDataControllerTest passed.\n";
