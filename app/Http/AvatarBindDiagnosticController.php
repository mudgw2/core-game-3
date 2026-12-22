<?php
declare(strict_types=1);

namespace Core\Http;

final class AvatarBindDiagnosticController
{
    private const MAX_BODY = 33554432;

    public function __construct(private readonly array $config) {}

    public function save(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');

        if (strtoupper($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || !$this->isSameOriginRequest()) {
            $this->respond(403, ['success' => false, 'error' => 'A same-origin POST request is required.']);
            return;
        }
        $type = strtolower(trim(explode(';', (string) ($_SERVER['CONTENT_TYPE'] ?? ''))[0]));
        $length = filter_var($_SERVER['CONTENT_LENGTH'] ?? null, FILTER_VALIDATE_INT);
        if ($type !== 'application/json' || $length === false || $length < 2 || $length > self::MAX_BODY) {
            $this->respond(413, ['success' => false, 'error' => 'Diagnostic log payload must be JSON and no larger than 32 MB.']);
            return;
        }
        $raw = file_get_contents('php://input');
        if (!is_string($raw) || strlen($raw) !== $length) {
            $this->respond(400, ['success' => false, 'error' => 'Diagnostic log request was incomplete.']);
            return;
        }
        try {
            $payload = json_decode($raw, true, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            $this->respond(400, ['success' => false, 'error' => 'Diagnostic log JSON is malformed.']);
            return;
        }
        if (!is_array($payload) || !is_array($payload['diagnostic'] ?? null)
            || !in_array(($payload['diagnostic']['schema'] ?? ''), ['core-humanoid-bind-diagnostic-v1', 'core-humanoid-bind-diagnostic-v2', 'core-humanoid-bind-diagnostic-v3', 'core-humanoid-bind-diagnostic-v4', 'core-humanoid-bind-diagnostic-v5', 'core-humanoid-bind-diagnostic-v6'], true)
            || !is_array($payload['diagnostic']['bones'] ?? null)) {
            $this->respond(422, ['success' => false, 'error' => 'CORE Humanoid diagnostic schema is invalid.']);
            return;
        }

        $directory = (string) ($this->config['avatar_bind_diagnostic_directory'] ?? '');
        if ($directory === '') {
            $this->respond(500, ['success' => false, 'error' => 'Project diagnostic log directory is not configured.']);
            return;
        }
        if (!is_dir($directory) && !@mkdir($directory, 0750, true) && !is_dir($directory)) {
            $this->respond(500, ['success' => false, 'error' => 'Private diagnostic log directory could not be created.']);
            return;
        }
        if (!is_writable($directory)) {
            $this->respond(500, ['success' => false, 'error' => 'Private diagnostic log directory is not writable.']);
            return;
        }

        $id = gmdate('Ymd-His') . '-' . bin2hex(random_bytes(5));
        $filename = 'core-humanoid-bind-' . $id . '.json';
        $record = [
            'schema' => 'core-humanoid-bind-log-v1',
            'created_at' => gmdate('c'),
            'source_candidate' => substr((string) ($payload['candidate'] ?? 'unknown'), 0, 180),
            'processing_error' => substr((string) ($payload['error'] ?? ''), 0, 2000),
            'diagnostic' => $payload['diagnostic'],
        ];
        try {
            $json = json_encode($record, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . PHP_EOL;
            $path = $directory . DIRECTORY_SEPARATOR . $filename;
            if (file_put_contents($path, $json, LOCK_EX) !== strlen($json)) {
                @unlink($path);
                throw new \RuntimeException('Incomplete diagnostic log write.');
            }
        } catch (\Throwable) {
            $this->respond(500, ['success' => false, 'error' => 'Diagnostic log could not be written.']);
            return;
        }

        $this->respond(201, [
            'success' => true,
            'filename' => $filename,
            'storage' => $directory,
            'bone_count' => count($payload['diagnostic']['bones']),
            'bytes' => strlen($json),
        ]);
    }

    private function isSameOriginRequest(): bool
    {
        $origin = parse_url((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
        $host = parse_url('http://' . (string) ($_SERVER['HTTP_HOST'] ?? ''));
        if (!is_array($origin) || !is_array($host) || empty($origin['host']) || empty($host['host'])) return false;
        $secure = !empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off';
        $scheme = $secure ? 'https' : 'http';
        if (strtolower((string) ($origin['scheme'] ?? '')) !== $scheme
            || strtolower((string) $origin['host']) !== strtolower((string) $host['host'])) return false;
        return ($origin['port'] ?? ($secure ? 443 : 80)) === ($host['port'] ?? ($secure ? 443 : 80))
            && strtolower((string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin')) === 'same-origin';
    }

    private function respond(int $status, array $payload): void
    {
        http_response_code($status);
        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
}
