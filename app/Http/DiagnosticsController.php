<?php
declare(strict_types=1);
namespace Core\Http;

use Core\Core\Logger;

final class DiagnosticsController
{
    private const MAX_BODY = 16384;
    private const MAX_EVENTS = 20;
    private const MAX_REQUESTS_PER_MINUTE = 30;

    public function __construct(private readonly Logger $logger) {}

    public function receive(string $requestCorrelationId): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $expected = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? '');
        if ($origin === '' || !hash_equals($expected, $origin) || ($_SERVER['HTTP_X_CORE_TELEMETRY'] ?? '') !== '1') {
            http_response_code(403); echo json_encode(['error' => 'Telemetry request rejected.']); return;
        }
        if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
            http_response_code(415); echo json_encode(['error' => 'Content-Type must be application/json.']); return;
        }
        $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($length < 1 || $length > self::MAX_BODY) {
            http_response_code(413); echo json_encode(['error' => 'Telemetry payload size is invalid.']); return;
        }
        if (!session_start(['use_strict_mode' => 1, 'cookie_httponly' => true, 'cookie_samesite' => 'Strict'])) {
            http_response_code(503); echo json_encode(['error' => 'Telemetry rate limiter unavailable.']); return;
        }
        $now = time();
        $window = $_SESSION['core_telemetry_window'] ?? ['started' => $now, 'count' => 0];
        if (($now - (int) $window['started']) >= 60) $window = ['started' => $now, 'count' => 0];
        if ((int) $window['count'] >= self::MAX_REQUESTS_PER_MINUTE) {
            session_write_close(); http_response_code(429); echo json_encode(['error' => 'Telemetry rate limit exceeded.']); return;
        }
        $window['count']++;
        $_SESSION['core_telemetry_window'] = $window;
        session_write_close();

        $raw = file_get_contents('php://input');
        if ($raw === false || strlen($raw) > self::MAX_BODY) {
            http_response_code(413); echo json_encode(['error' => 'Telemetry payload size is invalid.']); return;
        }
        try { $payload = json_decode($raw, true, 8, JSON_THROW_ON_ERROR); }
        catch (\JsonException) { http_response_code(400); echo json_encode(['error' => 'Malformed telemetry JSON.']); return; }

        if (!is_array($payload) || !isset($payload['runtime_id'], $payload['events'])
            || !is_string($payload['runtime_id']) || !preg_match('/^[a-f0-9]{32}$/', $payload['runtime_id'])
            || !is_array($payload['events']) || count($payload['events']) < 1 || count($payload['events']) > self::MAX_EVENTS) {
            http_response_code(400); echo json_encode(['error' => 'Telemetry schema is invalid.']); return;
        }
        $allowed = ['user_agent','platform','language','viewport_width','viewport_height','device_pixel_ratio',
            'visibility','webgl2','max_texture_size','max_anisotropy','three_version','asset','duration_ms',
            'message','route','stage','reason'];
        foreach ($payload['events'] as $event) {
            if (!is_array($event) || !isset($event['name']) || !is_string($event['name'])) {
                http_response_code(400); echo json_encode(['error' => 'Telemetry event is invalid.']); return;
            }
            $name = preg_replace('/[^a-zA-Z0-9_.-]/', '', substr($event['name'], 0, 64));
            $context = [];
            foreach (($event['context'] ?? []) as $key => $value) {
                if (!in_array($key, $allowed, true) || (!is_scalar($value) && $value !== null)) continue;
                $context[$key] = is_string($value) ? substr($value, 0, 256) : $value;
            }
            $severity = str_contains(strtolower($name), 'error') || str_contains(strtolower($name), 'failed') ? 'warning' : 'info';
            $ok = $this->logger->write($severity, 'browser', $name, 'client_telemetry', $payload['runtime_id'], [
                'request_correlation_id' => $requestCorrelationId, 'client' => $context,
            ], isset($event['elapsed_ms']) && is_numeric($event['elapsed_ms'])
                ? max(0, min(600000, (float) $event['elapsed_ms'])) : null);
            if (!$ok) { http_response_code(503); echo json_encode(['error' => 'Private telemetry storage is unavailable.']); return; }
        }
        http_response_code(202);
        echo json_encode(['accepted' => count($payload['events'])]);
    }
}
