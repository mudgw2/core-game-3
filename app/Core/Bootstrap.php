<?php
declare(strict_types=1);

namespace Core\Core;

use Core\Http\AssetCatalogController;
use Core\Http\AvatarProcessingController;
use Core\Http\AvatarBindDiagnosticController;
use Core\Http\CandidateAnimationSaveController;
use Core\Http\CandidateDeleteController;
use Core\Http\AnimationLibraryImportController;
use Core\Http\DiagnosticsController;
use Core\Http\EnvironmentWorldDataController;
use Core\Http\CelestialSystemController;
use Core\Http\GameController;
use Core\Http\RoadmapController;
use Core\Http\WaterConfigController;

final class Bootstrap
{
    public static function run(string $root): void
    {
        $started = microtime(true);
        $config = require $root . '/config/app.php';
        $correlationId = bin2hex(random_bytes(16));
        $logger = new Logger($config['log_directory']);
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $scriptName = str_replace('\\\\', '/', $_SERVER['SCRIPT_NAME'] ?? '/');
        $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        if (str_ends_with($scriptName, '/dev/avatars/index.php')) {
            $path = '/dev/avatars';
        } elseif (str_ends_with($scriptName, '/dev/environment/index.php')) {
            $path = '/dev/environment';
        } elseif (str_ends_with($scriptName, '/dev/celestial/index.php')) {
            $path = '/dev/celestial';
        } else {
            $base = rtrim(str_replace('\\\\', '/', dirname($scriptName)), '/');
            if ($base !== '' && $base !== '/' && str_starts_with($path, $base)) $path = substr($path, strlen($base));
        }
        $path = '/' . trim($path, '/');
        if ($path !== '/') $path = rtrim($path, '/');

        set_error_handler(static function (int $severity, string $message, string $file, int $line): bool {
            if (!(error_reporting() & $severity)) return false;
            throw new \ErrorException($message, 0, $severity, $file, $line);
        });
        set_exception_handler(static function (\Throwable $exception) use ($logger, $correlationId): void {
            $logger->write('error', 'http', 'uncaught_exception', 'request', $correlationId, [
                'exception' => get_class($exception), 'message' => substr($exception->getMessage(), 0, 500),
                'file' => basename($exception->getFile()), 'line' => $exception->getLine(),
            ]);
            if (!headers_sent()) { http_response_code(500); header('Content-Type: application/json; charset=utf-8'); }
            echo json_encode(['error' => 'Unexpected server error.', 'correlation_id' => $correlationId]);
        });

        $logger->write('info', 'http', 'request_started', $method . ' ' . $path, $correlationId, [
            'build' => $config['build'], 'environment' => $config['environment'],
        ]);
        try {
            if ($method === 'GET' && $path === '/') {
                header('Content-Type: text/html; charset=utf-8');
                require $root . '/app/Views/home.php';
            } elseif ($method === 'GET' && $path === '/dev/avatars') {
                (new GameController($config))->show();
            } elseif ($method === 'GET' && $path === '/dev/environment') {
                header('Content-Type: text/html; charset=utf-8');
                require $root . '/app/Views/environment-dev.php';
            } elseif ($method === 'GET' && $path === '/dev/celestial') {
                header('Content-Type: text/html; charset=utf-8');
                require $root . '/app/Views/celestial-dev.php';
            } elseif (in_array($method, ['GET', 'POST'], true) && $path === '/water-config.php') {
                (new WaterConfigController($root))->handle($method);
            } elseif ($method === 'GET' && $path === '/environment-world.php') {
                (new EnvironmentWorldDataController())->show();
            } elseif ($method === 'GET' && $path === '/celestial-system.php') {
                (new CelestialSystemController())->show();
            } elseif ($method === 'GET' && $path === '/roadmap') {
                (new RoadmapController($root))->show();
            } elseif ($method === 'GET' && $path === '/assets.php') {
                (new AssetCatalogController($config['asset_sources']))->show();
            } elseif ($method === 'POST' && $path === '/animation-library-import.php') {
                (new AnimationLibraryImportController($config))->import();
            } elseif ($method === 'GET' && $path === '/avatar-processing.php') {
                (new AvatarProcessingController($config))->preflight();
            } elseif ($method === 'POST' && $path === '/avatar-processing-save.php') {
                (new CandidateAnimationSaveController($config))->save();
            } elseif ($method === 'POST' && $path === '/avatar-bind-diagnostic.php') {
                (new AvatarBindDiagnosticController($config))->save();
            } elseif ($method === 'POST' && $path === '/candidate-delete.php') {
                (new CandidateDeleteController($config))->delete();
            } elseif ($method === 'POST' && $path === '/diagnostics.php') {
                (new DiagnosticsController($logger))->receive($correlationId);
            } else {
                http_response_code(404);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode(['error' => 'Not found']);
            }
        } catch (\Throwable $exception) {
            $logger->write('error', 'http', 'request_failed', $method . ' ' . $path, $correlationId, [
                'exception' => get_class($exception), 'message' => substr($exception->getMessage(), 0, 500),
            ]);
            throw $exception;
        } finally {
            $logger->write('info', 'http', 'request_completed', $method . ' ' . $path, $correlationId, [
                'status' => http_response_code(),
            ], (microtime(true) - $started) * 1000);
        }
    }
}
