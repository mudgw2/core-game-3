<?php
declare(strict_types=1);

namespace Core\Http;

use Core\Modules\Universe\PlanetaryClimateGenerator;
use Core\Modules\Universe\PlanetaryGeographyGenerator;
use Core\Modules\Universe\PlanetaryTerrainGenerator;
use Core\Modules\Universe\UniverseGenerator;
use Core\Modules\Universe\WorldEnvironmentProfile;
use Core\Modules\Universe\WorldGenerator;
use Core\Modules\Universe\CelestialSystemGenerator;

final class EnvironmentWorldDataController
{
    public function show(): void
    {
        try {
            $seed = trim((string)($_GET['seed'] ?? '1337'));
            $systemNumber = filter_var($_GET['system'] ?? 1, FILTER_VALIDATE_INT);
            $worldSlot = filter_var($_GET['world'] ?? 1, FILTER_VALIDATE_INT);
            if ($seed === '' || strlen($seed) > 120) throw new \InvalidArgumentException('Seed must contain 1–120 characters.');
            if ($systemNumber === false || $systemNumber < 1 || $systemNumber > 100) throw new \InvalidArgumentException('System must be between 1 and 100.');
            if ($worldSlot === false || $worldSlot < 1 || $worldSlot > 32) throw new \InvalidArgumentException('World slot must be between 1 and 32.');

            $universe = (new UniverseGenerator())->generate($seed);
            $system = $universe['systems'][$systemNumber - 1] ?? null;
            if ($system === null) throw new \OutOfBoundsException('That system does not exist in this generated universe.');

            $worlds = (new WorldGenerator())->generateForSystem($seed, $system);
            $celestial = (new CelestialSystemGenerator())->generate($seed, $systemNumber);
            $world = $worlds[$worldSlot - 1] ?? null;
            if ($world === null) throw new \OutOfBoundsException('That world slot does not exist in this system.');

            $testUwp = strtoupper(trim((string)($_GET['uwp'] ?? '')));
            if ($testUwp !== '') {
                if (!preg_match('/^[A-EX][0-9A-F]{7}$/', $testUwp)) {
                    throw new \InvalidArgumentException('Test UWP must be 8 characters: starport plus seven hexadecimal profile digits.');
                }
                $digits = str_split(substr($testUwp, 1));
                [$size, $atmosphere, $hydrographics, $population, $government, $lawLevel, $techLevel] = array_map(
                    static fn(string $digit): int => hexdec($digit),
                    $digits
                );
                if ($size > 10) throw new \InvalidArgumentException('UWP size must be 0–A.');
                if ($hydrographics > 10) throw new \InvalidArgumentException('UWP hydrographics must be 0–A.');
                if ($population > 10 || $government > 15 || $lawLevel > 15 || $techLevel > 15) {
                    throw new \InvalidArgumentException('UWP population must be 0–A; government, law and tech must be 0–F.');
                }
                if ($atmosphere === 0 && $hydrographics !== 0) {
                    throw new \InvalidArgumentException('An airless world (atmosphere 0) must have hydrographics 0.');
                }
                $type = match (true) {
                    $size === 0 => 'asteroid',
                    $atmosphere === 0 => 'airless',
                    $atmosphere >= 10 => 'exotic',
                    $hydrographics >= 7 => 'ocean',
                    $hydrographics <= 1 => 'desert',
                    $size >= 8 => 'large_terrestrial',
                    default => 'temperate',
                };
                $world = array_merge($world, [
                    'uwp' => $testUwp,
                    'starport' => $testUwp[0],
                    'size' => $size,
                    'atmosphere' => $atmosphere,
                    'hydrographics' => $hydrographics,
                    'population' => $population,
                    'government' => $government,
                    'law_level' => $lawLevel,
                    'tech_level' => $techLevel,
                    'type' => $type,
                    'physical' => array_merge($world['physical'] ?? [], [
                        'radius_km' => $size === 0 ? 80 : $size * 800,
                        'atmosphere_code' => $atmosphere,
                        'hydrographics_code' => $hydrographics,
                        'estimated' => true,
                        'test_override' => true,
                    ]),
                    'uwp_test_override' => true,
                ]);
            }

            $geography = (new PlanetaryGeographyGenerator())->generate($world);
            $terrain = (new PlanetaryTerrainGenerator())->generate($world, $geography);
            $orbitalBody = null;
            foreach ($celestial['bodies'] ?? [] as $body) {
                if (($body['id'] ?? null) === ($world['id'] ?? null)) {
                    $orbitalBody = $body;
                    break;
                }
            }
            $climate = (new PlanetaryClimateGenerator())->generate($world, $geography, [
                'star' => $celestial['star'] ?? [],
                'body' => $orbitalBody,
            ]);
            $climateProfile = strtolower(trim((string)($_GET['climate'] ?? '')));
            $climatePresets = [
                'temperate' => 12.0,
                'arid' => 26.0,
                'tropical' => 29.0,
                'frozen' => -32.0,
            ];
            if ($climateProfile !== '') {
                if (!array_key_exists($climateProfile, $climatePresets)) {
                    throw new \InvalidArgumentException('Climate test profile must be temperate, arid, tropical or frozen.');
                }
                $climate['parameters']['mean_surface_temperature_c'] = $climatePresets[$climateProfile];
                $climate['parameters']['test_profile'] = $climateProfile;
                $climate['parameters']['test_override'] = true;
            }
            $environment = WorldEnvironmentProfile::fromWorld($world);

            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store');
            echo json_encode([
                'schema_version' => 2,
                'source' => 'CORE legacy authoritative generation modules',
                'preview' => ['uwp_override' => $testUwp !== '', 'original_uwp' => $worlds[$worldSlot - 1]['uwp'], 'climate_profile' => $climateProfile],
                'universe' => [
                    'id' => $universe['id'],
                    'seed' => $universe['seed'],
                    'generator_version' => $universe['generator_version'],
                    'settings' => $universe['settings'],
                    'system_count' => $universe['system_count'],
                    'constellation_count' => $universe['constellation_count'],
                ],
                'constellation' => [
                    'id' => $system['constellation_id'],
                    'seed' => $system['constellation_seed'],
                ],
                'celestial' => $celestial,
                'system' => [
                    'id' => $system['id'],
                    'seed' => $system['seed'],
                    'name' => $system['name'],
                    'ordinal' => $systemNumber,
                    'classification' => $system['classification'],
                    'star' => $system['star'],
                ],
                'world' => $world,
                'environment' => $environment,
                'geography' => $geography,
                'terrain' => $terrain,
                'climate' => $climate,
            ], JSON_THROW_ON_ERROR);
        } catch (\InvalidArgumentException|\OutOfBoundsException $error) {
            http_response_code(400);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['error' => $error->getMessage()]);
        }
    }
}
