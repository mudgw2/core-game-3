<?php
declare(strict_types=1);

namespace Core\\Http;

use Core\\Modules\\Universe\\PlanetaryClimateGenerator;
use Core\\Modules\\Universe\\PlanetaryGeographyGenerator;
use Core\\Modules\\Universe\\PlanetaryTerrainGenerator;
use Core\\Modules\\Universe\\UniverseGenerator;
use Core\\Modules\\Universe\\WorldEnvironmentProfile;
use Core\\Modules\\Universe\\WorldGenerator;

final class EnvironmentWorldDataController
{
    public function show(): void
    {
        try {
            $seed = trim((string)($_GET['seed'] ?? '1337'));
            $systemNumber = filter_var($_GET['system'] ?? 1, FILTER_VALIDATE_INT);
            $worldSlot = filter_var($_GET['world'] ?? 1, FILTER_VALIDATE_INT);
            if ($seed === '' || strlen($seed) > 120) throw new \\InvalidArgumentException('Seed must contain 1–120 characters.');
            if ($systemNumber === false || $systemNumber < 1 || $systemNumber > 100) throw new \\InvalidArgumentException('System must be between 1 and 100.');
            if ($worldSlot === false || $worldSlot < 1 || $worldSlot > 32) throw new \\InvalidArgumentException('World slot must be between 1 and 32.');

            $universe = (new UniverseGenerator())->generate($seed);
            $system = $universe['systems'][$systemNumber - 1] ?? null;
            if ($system === null) throw new \\OutOfBoundsException('That system does not exist in this generated universe.');

            $worlds = (new WorldGenerator())->generateForSystem($seed, $system);
            $world = $worlds[$worldSlot - 1] ?? null;
            if ($world === null) throw new \\OutOfBoundsException('That world slot does not exist in this system.');

            $geography = (new PlanetaryGeographyGenerator())->generate($world);
            $terrain = (new PlanetaryTerrainGenerator())->generate($world, $geography);
            $climate = (new PlanetaryClimateGenerator())->generate($world, $geography);
            $environment = WorldEnvironmentProfile::fromWorld($world);

            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store');
            echo json_encode([
                'schema_version' => 2,
                'source' => 'CORE legacy authoritative generation modules',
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
        } catch (\\InvalidArgumentException|\\OutOfBoundsException $error) {
            http_response_code(400);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['error' => $error->getMessage()]);
        }
    }
}
