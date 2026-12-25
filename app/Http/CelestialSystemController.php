<?php
declare(strict_types=1);

namespace Core\Http;

use Core\Modules\Universe\CelestialSystemGenerator;
use Core\Modules\Universe\UniverseGenerator;
use RuntimeException;
use InvalidArgumentException;

final class CelestialSystemController
{
    public function show(): void
    {
        try {
            $seed = trim((string)($_GET['seed'] ?? '1337'));
            if (($_GET['mode'] ?? '') === 'universe') {
                $data = (new UniverseGenerator())->generate($seed);
                unset($data['systems']); // grouped hierarchy is sufficient for the workbench
                header('Content-Type: application/json; charset=utf-8');
                header('Cache-Control: no-store');
                echo json_encode($data, JSON_THROW_ON_ERROR);
                return;
            }
            $system = filter_var($_GET['system'] ?? 1, FILTER_VALIDATE_INT);
            if ($system === false) throw new InvalidArgumentException('System number must be an integer.');
            $data = (new CelestialSystemGenerator())->generate($seed, $system);
            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store');
            echo json_encode($data, JSON_THROW_ON_ERROR);
        } catch (InvalidArgumentException | RuntimeException $error) {
            http_response_code(400);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['error' => $error->getMessage()]);
        }
    }
}
