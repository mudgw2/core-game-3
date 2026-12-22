<?php
declare(strict_types=1);

namespace Core\Http;

final class CandidateAnimationSaveController
{
    private const MAX_BYTES = 536870912;

    public function __construct(private readonly array $config) {}

    public function save(): void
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
        $contentType = strtolower(trim(explode(';', (string) ($_SERVER['CONTENT_TYPE'] ?? ''))[0]));
        if ($contentType !== 'application/octet-stream') {
            $this->respond(415, ['success' => false, 'error' => 'application/octet-stream is required.']);
            return;
        }
        $contentLength = filter_var($_SERVER['CONTENT_LENGTH'] ?? null, FILTER_VALIDATE_INT);
        if ($contentLength === false || $contentLength < 20 || $contentLength > self::MAX_BYTES) {
            $this->respond(413, ['success' => false, 'error' => 'Processed GLB must be between 20 bytes and 512 MB.']);
            return;
        }

        $sourceFilename = rawurldecode((string) ($_SERVER['HTTP_X_CORE_SOURCE_FILENAME'] ?? ''));
        if ($sourceFilename === '' || basename($sourceFilename) !== $sourceFilename
            || !preg_match('/^[A-Za-z0-9][A-Za-z0-9._ -]{0,159}\\.glb$/i', $sourceFilename)) {
            $this->respond(400, ['success' => false, 'error' => 'Invalid source candidate filename.']);
            return;
        }
        $clipCount = filter_var($_SERVER['HTTP_X_CORE_CLIP_COUNT'] ?? null, FILTER_VALIDATE_INT);
        if ($clipCount === false || $clipCount < 1 || $clipCount > 500) {
            $this->respond(400, ['success' => false, 'error' => 'Invalid selected animation count.']);
            return;
        }

        $candidateDirectory = '';
        foreach (($this->config['asset_sources'] ?? []) as $source) {
            if (($source['category'] ?? '') === 'candidate') {
                $candidateDirectory = (string) ($source['directory'] ?? '');
                break;
            }
        }
        $root = $candidateDirectory !== '' ? realpath($candidateDirectory) : false;
        $sourceEntry = $root !== false ? $root . DIRECTORY_SEPARATOR . $sourceFilename : '';
        $sourcePath = $root !== false && !is_link($sourceEntry) ? realpath($sourceEntry) : false;
        if ($root === false || !is_dir($root) || !is_writable($root)
            || $sourcePath === false || dirname($sourcePath) !== $root
            || !is_file($sourcePath) || is_link($sourcePath) || !is_readable($sourcePath)) {
            $this->respond(404, ['success' => false, 'error' => 'Source candidate is unavailable in the configured candidate directory.']);
            return;
        }

        $temporary = $root . DIRECTORY_SEPARATOR . '.processed-' . bin2hex(random_bytes(12)) . '.tmp';
        $input = fopen('php://input', 'rb');
        $output = fopen($temporary, 'xb');
        if ($input === false || $output === false) {
            if (is_resource($input)) fclose($input);
            if (is_resource($output)) fclose($output);
            @unlink($temporary);
            $this->respond(500, ['success' => false, 'error' => 'Could not initialize processed GLB storage.']);
            return;
        }
        try {
            $written = stream_copy_to_stream($input, $output, self::MAX_BYTES + 1);
            if (!is_int($written) || !fflush($output)) {
                throw new \\RuntimeException('Processed GLB stream write failed.');
            }
        } catch (\\Throwable $exception) {
            @unlink($temporary);
            $this->respond(500, ['success' => false, 'error' => 'Could not finish writing the processed GLB.']);
            return;
        } finally {
            fclose($input);
            fclose($output);
        }
        if (!is_int($written) || $written !== $contentLength || $written > self::MAX_BYTES) {
            @unlink($temporary);
            $this->respond(422, ['success' => false, 'error' => 'Uploaded GLB size did not match the request.']);
            return;
        }
        $headerHandle = fopen($temporary, 'rb');
        $header = $headerHandle ? fread($headerHandle, 12) : false;
        if (is_resource($headerHandle)) fclose($headerHandle);
        if (!is_string($header) || !self::isValidGlbHeader($header, $written)) {
            @unlink($temporary);
            $this->respond(422, ['success' => false, 'error' => 'Export is not a structurally valid GLB 2.0 file.']);
            return;
        }
        $hash = hash_file('sha256', $temporary);
        if (!is_string($hash)) {
            @unlink($temporary);
            $this->respond(500, ['success' => false, 'error' => 'Could not verify processed GLB hash.']);
            return;
        }

        $stem = pathinfo($sourceFilename, PATHINFO_FILENAME);
        $stem = preg_replace('/[^A-Za-z0-9._-]+/', '-', $stem) ?: 'candidate';
        $stem = trim($stem, '.-_') ?: 'candidate';
        $filename = substr($stem, 0, 100) . '-processed-' . substr($hash, 0, 12) . '.glb';
        $destination = $root . DIRECTORY_SEPARATOR . $filename;
        if (is_link($destination)) {
            @unlink($temporary);
            $this->respond(409, ['success' => false, 'error' => 'Processed candidate destination is a symbolic link; no file was written.']);
            return;
        }
        if (is_file($destination)) {
            $existingHash = hash_file('sha256', $destination);
            if (is_string($existingHash) && hash_equals($hash, $existingHash)) {
                @unlink($temporary);
                $this->respond(200, [
                    'success' => true, 'already_exists' => true, 'filename' => $filename,
                    'url' => '/core-game-3/public/assets/model-candidates/' . rawurlencode($filename),
                    'sha256' => $hash, 'size_bytes' => $written, 'clip_count' => $clipCount,
                ]);
                return;
            }
            do {
                $filename = substr($stem, 0, 90) . '-processed-' . substr($hash, 0, 12) . '-' . bin2hex(random_bytes(4)) . '.glb';
                $destination = $root . DIRECTORY_SEPARATOR . $filename;
            } while (file_exists($destination) || is_link($destination));
        }
        if (is_file($destination) || is_link($destination)) {
            @unlink($temporary);
            $this->respond(200, [
                'success' => true, 'already_exists' => true, 'filename' => $filename,
                'url' => '/core-game-3/public/assets/model-candidates/' . rawurlencode($filename),
                'sha256' => $hash, 'size_bytes' => $written, 'clip_count' => $clipCount,
            ]);
            return;
        }
        if (!rename($temporary, $destination)) {
            @unlink($temporary);
            $this->respond(500, ['success' => false, 'error' => 'Could not store the processed candidate.']);
            return;
        }
        $storedHash = hash_file('sha256', $destination);
        if (!is_string($storedHash) || !hash_equals($hash, $storedHash)) {
            @unlink($destination);
            $this->respond(500, ['success' => false, 'error' => 'Stored processed GLB failed hash verification.']);
            return;
        }

        $this->respond(201, [
            'success' => true, 'already_exists' => false, 'filename' => $filename,
            'url' => '/core-game-3/public/assets/model-candidates/' . rawurlencode($filename),
            'sha256' => $hash, 'size_bytes' => $written, 'clip_count' => $clipCount,
        ]);
    }

    public static function isValidGlbHeader(string $header, int $size): bool
    {
        if (strlen($header) !== 12 || $size < 20 || substr($header, 0, 4) !== 'glTF') return false;
        $version = unpack('Vversion', substr($header, 4, 4))['version'] ?? 0;
        $length = unpack('Vlength', substr($header, 8, 4))['length'] ?? 0;
        return $version === 2 && $length === $size;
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
        $fetchSite = strtolower((string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin'));
        return $fetchSite === 'same-origin';
    }

    private function respond(int $status, array $payload): void
    {
        http_response_code($status);
        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
}
