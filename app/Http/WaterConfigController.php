<?php
declare(strict_types=1);

namespace Core\\Http;

final class WaterConfigController
{
    private const MAX_BYTES = 16384;
    private const FIELDS = [
        'shallowColor' => ['color'], 'deepColor' => ['color'], 'shallowTint' => ['color'],
        'shallowTintStrength' => [0, 1], 'depthColorStart' => [0, 500], 'depthColorEnd' => [1, 500],
        'opacityShallow' => [0, 1], 'opacityDeep' => [0, 1],
        'opacityDepthStart' => [0, 500], 'opacityDepthEnd' => [1, 500],
        'reflectionStrength' => [0, 1], 'reflectionDepthStart' => [0, 500], 'reflectionDepthEnd' => [1, 500],
        'waveDistanceStart' => [0, 50000], 'waveDistanceEnd' => [1, 50000],
        'waveFrequency1' => [0.0001, 1], 'waveFrequency2' => [0.0001, 1], 'waveFrequency3' => [0.0001, 1],
        'waveSpeed1' => [-10, 10], 'waveSpeed2' => [-10, 10], 'waveSpeed3' => [-10, 10],
        'waveAmplitude1' => [0, 10], 'waveAmplitude2' => [0, 10], 'waveAmplitude3' => [0, 10],
        'foamOpacity' => [0, 1], 'foamEdgeStart' => [0, 10], 'foamEdgeEnd' => [0.001, 10],
    ];

    public function __construct(private readonly string $projectRoot) {}

    public function handle(string $method): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');

        if (!$this->startSession()) {
            $this->respond(503, ['success' => false, 'error' => 'Editor session could not be started.']);
            return;
        }

        if ($method === 'GET') {
            $this->respond(200, [
                'authenticated' => !empty($_SESSION['core_water_editor_authenticated']),
                'csrf' => $_SESSION['core_water_editor_csrf'] ?? null,
            ]);
            return;
        }

        if ($method !== 'POST' || !$this->sameOrigin()) {
            $this->respond($method === 'POST' ? 403 : 405, ['success' => false, 'error' => 'Request not allowed.']);
            return;
        }
        if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
            $this->respond(415, ['success' => false, 'error' => 'application/json is required.']);
            return;
        }
        $length = filter_var($_SERVER['CONTENT_LENGTH'] ?? null, FILTER_VALIDATE_INT);
        if ($length === false || $length < 2 || $length > self::MAX_BYTES) {
            $this->respond(413, ['success' => false, 'error' => 'Request size is invalid.']);
            return;
        }
        $raw = file_get_contents('php://input');
        if (!is_string($raw) || strlen($raw) > self::MAX_BYTES) {
            $this->respond(413, ['success' => false, 'error' => 'Request size is invalid.']);
            return;
        }
        try { $payload = json_decode($raw, true, 8, JSON_THROW_ON_ERROR); }
        catch (\\JsonException) {
            $this->respond(400, ['success' => false, 'error' => 'Malformed JSON.']);
            return;
        }
        if (!is_array($payload)) {
            $this->respond(400, ['success' => false, 'error' => 'Invalid request body.']);
            return;
        }

        $action = $payload['action'] ?? '';
        if ($action === 'login') {
            $this->login($payload);
            return;
        }
        if ($action !== 'save') {
            $this->respond(400, ['success' => false, 'error' => 'Unknown action.']);
            return;
        }
        if (empty($_SESSION['core_water_editor_authenticated'])) {
            $this->respond(401, ['success' => false, 'error' => 'Editor login required.']);
            return;
        }
        $csrf = (string)($_SERVER['HTTP_X_CORE_CSRF'] ?? '');
        $expected = (string)($_SESSION['core_water_editor_csrf'] ?? '');
        if ($expected === '' || !hash_equals($expected, $csrf)) {
            $this->respond(403, ['success' => false, 'error' => 'Security token expired. Reload the page and try again.']);
            return;
        }
        $config = $payload['config'] ?? null;
        $validated = $this->validateConfig($config);
        if ($validated === null) {
            $this->respond(422, ['success' => false, 'error' => 'Water settings contain missing, unknown, or invalid values.']);
            return;
        }
        $this->saveConfig($validated);
    }

    private function login(array $payload): void
    {
        $password = getenv('CORE_ENVIRONMENT_EDITOR_PASSWORD');
        if (!is_string($password) || strlen($password) < 16) {
            $this->respond(503, ['success' => false, 'error' => 'Server editor password is not configured (minimum 16 characters).']);
            return;
        }
        $now = time();
        $attempts = $_SESSION['core_water_login_attempts'] ?? ['started' => $now, 'count' => 0];
        if ($now - (int)$attempts['started'] >= 300) $attempts = ['started' => $now, 'count' => 0];
        if ((int)$attempts['count'] >= 5) {
            $this->respond(429, ['success' => false, 'error' => 'Too many attempts. Wait five minutes and try again.']);
            return;
        }
        $attempts['count']++;
        $_SESSION['core_water_login_attempts'] = $attempts;
        if (!isset($payload['password']) || !is_string($payload['password']) || !hash_equals($password, $payload['password'])) {
            $this->respond(401, ['success' => false, 'error' => 'Incorrect editor password.']);
            return;
        }
        session_regenerate_id(true);
        $_SESSION['core_water_editor_authenticated'] = true;
        $_SESSION['core_water_editor_csrf'] = bin2hex(random_bytes(32));
        unset($_SESSION['core_water_login_attempts']);
        $this->respond(200, ['success' => true, 'authenticated' => true, 'csrf' => $_SESSION['core_water_editor_csrf']]);
    }

    private function validateConfig(mixed $config): ?array
    {
        if (!is_array($config) || array_diff(array_keys($config), array_merge(['version'], array_keys(self::FIELDS))) !== []) return null;
        $result = ['version' => 1];
        foreach (self::FIELDS as $key => $rule) {
            if (!array_key_exists($key, $config)) return null;
            $value = $config[$key];
            if ($rule[0] === 'color') {
                if (!is_string($value) || !preg_match('/^#[0-9a-fA-F]{6}$/', $value)) return null;
                $result[$key] = strtolower($value);
            } else {
                if (!is_int($value) && !is_float($value)) return null;
                $number = (float)$value;
                if (!is_finite($number) || $number < $rule[0] || $number > $rule[1]) return null;
                $result[$key] = $number;
            }
        }
        return $result;
    }

    private function saveConfig(array $config): void
    {
        $directory = $this->projectRoot . '/data/environment';
        $target = $directory . '/water.json';
        if (!is_dir($directory) || !is_writable($directory) || is_link($target)) {
            $this->respond(500, ['success' => false, 'error' => 'Water configuration directory is not writable or target is unsafe.']);
            return;
        }
        $lock = fopen($directory . '/.water-config.lock', 'c');
        if ($lock === false || !flock($lock, LOCK_EX)) {
            if (is_resource($lock)) fclose($lock);
            $this->respond(503, ['success' => false, 'error' => 'Could not lock water configuration.']);
            return;
        }
        $temporary = $directory . '/.water-' . bin2hex(random_bytes(12)) . '.tmp';
        try {
            $json = json_encode($config, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . "\\n";
            $handle = fopen($temporary, 'xb');
            if ($handle === false) throw new \\RuntimeException('Could not create temporary configuration.');
            try {
                if (fwrite($handle, $json) !== strlen($json) || !fflush($handle)) {
                    throw new \\RuntimeException('Could not write complete configuration.');
                }
            } finally { fclose($handle); }
            if (!rename($temporary, $target)) throw new \\RuntimeException('Could not replace water configuration.');
            $this->respond(200, ['success' => true, 'saved' => true, 'updated_at' => gmdate('c')]);
        } catch (\\Throwable $error) {
            if (is_file($temporary)) @unlink($temporary);
            $this->respond(500, ['success' => false, 'error' => 'Could not save water configuration.']);
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    private function startSession(): bool
    {
        if (session_status() === PHP_SESSION_ACTIVE) return true;
        $secure = !empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off';
        return session_start([
            'use_strict_mode' => 1, 'use_only_cookies' => 1,
            'cookie_httponly' => true, 'cookie_secure' => $secure,
            'cookie_samesite' => 'Strict', 'cookie_path' => '/core-game-3/',
        ]);
    }

    private function sameOrigin(): bool
    {
        $origin = parse_url((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
        $host = parse_url('http://' . (string)($_SERVER['HTTP_HOST'] ?? ''));
        if (!is_array($origin) || !is_array($host) || empty($origin['host']) || empty($host['host'])) return false;
        $secure = !empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off';
        $scheme = $secure ? 'https' : 'http';
        $expectedPort = $host['port'] ?? ($secure ? 443 : 80);
        $originPort = $origin['port'] ?? ($secure ? 443 : 80);
        return strtolower((string)($origin['scheme'] ?? '')) === $scheme
            && strtolower((string)$origin['host']) === strtolower((string)$host['host'])
            && $expectedPort === $originPort
            && strtolower((string)($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin')) === 'same-origin';
    }

    private function respond(int $status, array $payload): void
    {
        http_response_code($status);
        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
}
