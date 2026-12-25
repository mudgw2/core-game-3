<?php
declare(strict_types=1);

$moduleRoot = dirname(__DIR__, 2) . '/app/Modules/Universe/';
require_once $moduleRoot . 'UniverseGenerator.php';
require_once $moduleRoot . 'CelestialSystemGenerator.php';
require_once $moduleRoot . 'CelestialSystemRepository.php';

use Core\Modules\Universe\CelestialSystemGenerator;
use Core\Modules\Universe\CelestialSystemRepository;

$temporaryRoot = sys_get_temp_dir() . '/core-celestial-repository-' . bin2hex(random_bytes(6));
$repository = new CelestialSystemRepository($temporaryRoot);
$data = (new CelestialSystemGenerator())->generate('repository-test-seed', 1);
$created = $repository->save($data);
$loaded = $repository->load($created['record_id']);

if ($loaded['data'] !== $data) {
    throw new RuntimeException('Saved celestial-system data did not round-trip unchanged.');
}
if ($loaded['record_id'] !== $data['system']['id']) {
    throw new RuntimeException('Persisted record identity does not match generated system identity.');
}
$secondSave = $repository->save($data);
if ($secondSave['created_at'] !== $created['created_at']) {
    throw new RuntimeException('Saving an existing system must preserve its original creation timestamp.');
}
if ($repository->load($created['record_id'])['data'] !== $data) {
    throw new RuntimeException('Updated celestial-system record did not remain readable.');
}

try {
    $repository->load('../outside');
    throw new RuntimeException('Repository accepted an unsafe record identifier.');
} catch (RuntimeException $error) {
    if ($error->getMessage() === 'Repository accepted an unsafe record identifier.') throw $error;
}

$files = glob($temporaryRoot . '/storage/universes/celestial-systems/*.json') ?: [];
foreach ($files as $file) unlink($file);
foreach ([$temporaryRoot . '/storage/universes/celestial-systems', $temporaryRoot . '/storage/universes', $temporaryRoot . '/storage', $temporaryRoot] as $directory) {
    if (is_dir($directory)) rmdir($directory);
}

echo "CelestialSystemRepositoryTest passed.\n";
