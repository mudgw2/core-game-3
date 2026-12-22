<?php
declare(strict_types=1);

namespace Core\\Http;

final class CandidateDeleteController
{
    public function __construct(private readonly array $config) {}

    public function delete(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        if (strtoupper($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
            $this->respond(405, ['success' => false, 'error' => 'POST required.']);
            return;
        }
        if (!$this->isSameOriginRequest()) {
            $this->respond(403, ['success' => false, 'error' => 'Same-origin request required.']);
            return;
        }
        $payload = json_decode((string) file_get_contents('php://input'), true);
        $filename = is_array($payload) ? ($payload['filename'] ?? null) : null;
        if (!is_string($filename) || $filename === '' || basename($filename) !== $filename
            || !preg_match('/^[A-Za-z0-9][A-Za-z0-9._ -]{0,159}\\.glb$/i', $filename)) {
            $this->respond(400, ['success' => false, 'error' => 'Invalid candidate filename.']);
            return;
        }
        $directory = '';
        foreach (($this->config['asset_sources'] ?? []) as $source) {
            if (($source['category'] ?? '') === 'candidate') {
                $directory = (string) ($source['directory'] ?? '');
                break;
            }
        }
        $root = $directory !== '' ? realpath($directory) : false;
        $entry = $root !== false ? $root . DIRECTORY_SEPARATOR . $filename : '';
        $path = $root !== false && !is_link($entry) ? realpath($entry) : false;
        if ($root === false || !is_dir($root) || !is_writable($root)
            || $path === false || dirname($path) !== $root || !is_file($path)
            || is_link($path) || !is_writable($path)) {
            $this->respond(404, ['success' => false, 'error' => 'Candidate was not found or cannot be safely deleted.']);
            return;
        }
        $size = filesize($path);
        if (!unlink($path)) {
            $this->respond(500, ['success' => false, 'error' => 'Could not delete candidate file.']);
            return;
        }
        $this->respond(200, ['success' => true, 'filename' => $filename, 'deleted_bytes' => $size === false ? 0 : $size]);
    }

    private function isSameOriginRequest(): bool
    {
        $origin = parse_url((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
        $hostHeader = (string) ($_SERVER['HTTP_HOST'] ?? '');
        $host = parse_url('http://' . $hostHeader);
        if (!is_array($origin) || !is_array($host) || empty($origin['host']) || empty($host['host'])) return false;
        $secure = !empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off';
        $scheme = $secure ? 'https' : 'http';
        if (strtolower((string) ($origin['scheme'] ?? '')) !== $scheme
            || strtolower((string) $origin['host']) !== strtolower((string) $host['host'])) return false;
        $expectedPort = $host['port'] ?? ($secure ? 443 : 80);
        $originPort = $origin['port'] ?? ($secure ? 443 : 80);
        if ($expectedPort !== $originPort) return false;
        return strtolower((string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin')) === 'same-origin';
    }

    private function respond(int $status, array $payload): void
    {
        http_response_code($status);
        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
}
