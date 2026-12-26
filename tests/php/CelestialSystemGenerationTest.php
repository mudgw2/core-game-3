<?php
declare(strict_types=1);

$moduleRoot = dirname(__DIR__, 2) . '/app/Modules/Universe/';
require_once $moduleRoot . 'UniverseGenerator.php';
require_once $moduleRoot . 'WorldGenerator.php';
require_once $moduleRoot . 'CelestialSystemGenerator.php';

use Core\Modules\Universe\CelestialSystemGenerator;

$generator = new CelestialSystemGenerator();
$first = $generator->generate('celestial-fixture-seed', 1);
$again = $generator->generate('celestial-fixture-seed', 1);
$otherSeed = $generator->generate('celestial-fixture-seed-2', 1);

if ($first !== $again) {
    throw new RuntimeException('Celestial system generation is not deterministic for an identical seed and system number.');
}
if ($first['system']['id'] === $otherSeed['system']['id']) {
    throw new RuntimeException('Different universe seeds unexpectedly produced the same system identity.');
}
if ($first['generator'] !== CelestialSystemGenerator::GENERATOR_VERSION) {
    throw new RuntimeException('Celestial generator version is missing or incorrect.');
}
if (count($first['bodies']) < 4 || count($first['bodies']) > 8) {
    throw new RuntimeException('Celestial system body count is outside the prototype generation range.');
}
$lastOrbit = 0.0;
foreach ($first['bodies'] as $body) {
    if ($body['orbit_au'] <= $lastOrbit) {
        throw new RuntimeException('Natural body orbital distances must increase monotonically.');
    }
    if (!isset($body['id'], $body['type'], $body['orbital_period_days'], $body['moons'])) {
        throw new RuntimeException('Natural body is missing required identity, type, orbit, or moon data.');
    }
    foreach ($body['moons'] as $moon) {
        if (!isset($moon['id'], $moon['name'], $moon['radius_km'])) {
            throw new RuntimeException('Generated moon is missing required physical identity data.');
        }
    }
    $lastOrbit = $body['orbit_au'];
}
if (!isset($first['star']['spectral_class'], $first['star']['spectral_subclass'], $first['star']['luminosity_class'], $first['star']['stellar_classification'], $first['star']['temperature_k'], $first['star']['mass_solar'], $first['star']['radius_solar'], $first['star']['luminosity_solar'], $first['star']['estimated_main_sequence_lifetime_gyr'])) {
    throw new RuntimeException('Primary star is missing core stellar properties.');
}
if (isset($first['world']['population']) || isset($first['civilization'])) {
    throw new RuntimeException('Natural system prototype must not create a civilization layer.');
}
if (!isset($first['architecture']['frost_line_au']) || $first['architecture']['frost_line_au'] <= 0) {
    throw new RuntimeException('Natural-system architecture is missing its frost-line estimate.');
}
foreach ($first['bodies'] as $body) {
    if ($body['orbital_period_days'] <= 0 || $body['hill_sphere_radius_au'] < 0 || $body['eccentricity'] > 0.12) {
        throw new RuntimeException('Generated planetary orbital parameters are outside expected prototype bounds.');
    }
}
if (!str_contains($first['rules_profile'], 'not yet applied')) {
    throw new RuntimeException('Prototype must not claim Traveller rules have been implemented.');
}

$universe = (new \Core\Modules\Universe\UniverseGenerator())->generate('celestial-binary-fixture-1');
$foundBinary = false;
foreach ($universe['systems'] as $index => $system) {
    $generated = $generator->generate('celestial-binary-fixture-1', $index + 1);
    if ($system['classification'] === 'binary') {
        $foundBinary = true;
        if (count($generated['companions']) !== 1) {
            throw new RuntimeException('Binary system must generate one secondary star.');
        }
    } elseif ($generated['companions'] !== []) {
        throw new RuntimeException('Non-binary system unexpectedly generated a companion star.');
    }
}
if (!$foundBinary) {
    throw new RuntimeException('Binary fixture seed did not exercise binary star generation.');
}

echo "CelestialSystemGenerationTest passed.
";
