<?php
declare(strict_types=1);

namespace Core\Http;

final class AnimationLibraryImportController
{
    public function __construct(private readonly array $config) {}

    public function import(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        if (strtoupper($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
            $this->respond(405, ['success' => false, 'error' => 'POST required.']);
            return;
        }

        $payload = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($payload) || !is_string($payload['filename'] ?? null)
            || !is_array($payload['metadata'] ?? null)) {
            $this->respond(400, ['success' => false, 'error' => 'Invalid import request.']);
            return;
        }
        $filename = $payload['filename'];
        if ($filename === '' || basename($filename) !== $filename
            || !preg_match('/^[A-Za-z0-9][A-Za-z0-9._ -]{0,159}\\.glb$/i', $filename)) {
            $this->respond(400, ['success' => false, 'error' => 'Invalid discovery filename.']);
            return;
        }
        $metadata = $payload['metadata'];
        if (($metadata['classification'] ?? '') !== 'animation_library'
            || ($metadata['importable'] ?? false) !== true
            || ($metadata['tested'] ?? false) !== true
            || !is_array($metadata['validation'] ?? null)
            || ($metadata['validation']['status'] ?? '') !== 'passed'
            || !is_array($metadata['clips'] ?? null)) {
            $this->respond(422, ['success' => false, 'error' => 'The GLB was not classified as an importable animation library.']);
            return;
        }

        $sourceRoot = realpath((string) ($this->config['animation_discovery_directory'] ?? ''));
        $source = $sourceRoot !== false ? realpath($sourceRoot . DIRECTORY_SEPARATOR . $filename) : false;
        if ($sourceRoot === false || $source === false || dirname($source) !== $sourceRoot
            || !is_file($source) || !is_readable($source) || is_link($source)) {
            $this->respond(404, ['success' => false, 'error' => 'Discovery GLB not found.']);
            return;
        }
        $size = filesize($source);
        if ($size === false || $size < 20 || $size > 536870912) {
            $this->respond(422, ['success' => false, 'error' => 'GLB must be between 20 bytes and 512 MB.']);
            return;
        }
        $handle = fopen($source, 'rb');
        $header = $handle ? fread($handle, 12) : false;
        if (is_resource($handle)) fclose($handle);
        if (!is_string($header) || strlen($header) !== 12 || substr($header, 0, 4) !== 'glTF'
            || unpack('Vversion', substr($header, 4, 4))['version'] !== 2
            || unpack('Vlength', substr($header, 8, 4))['length'] !== $size) {
            $this->respond(422, ['success' => false, 'error' => 'File is not a structurally valid GLB 2.0 container.']);
            return;
        }

        $hash = hash_file('sha256', $source);
        if (!is_string($hash)) {
            $this->respond(500, ['success' => false, 'error' => 'Could not calculate source hash.']);
            return;
        }
        $libraryDirectory = (string) ($this->config['animation_library_directory'] ?? '');
        $manifestDirectory = (string) ($this->config['animation_manifest_directory'] ?? '');
        foreach ([$libraryDirectory, $manifestDirectory] as $directory) {
            if (!is_dir($directory) && !mkdir($directory, 0750, true) && !is_dir($directory)) {
                $this->respond(500, ['success' => false, 'error' => 'Could not create animation library storage.']);
                return;
            }
        }
        foreach (glob(rtrim($manifestDirectory, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . '*.json') ?: [] as $manifestPath) {
            $existing = json_decode((string) file_get_contents($manifestPath), true);
            if (is_array($existing) && hash_equals((string) ($existing['sha256'] ?? ''), $hash)) {
                $existingFilename = $existing['filename'] ?? '';
                $existingPath = is_string($existingFilename) && basename($existingFilename) === $existingFilename
                    ? realpath(rtrim($libraryDirectory, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . $existingFilename)
                    : false;
                $libraryRoot = realpath($libraryDirectory);
                $existingIsVerified = $libraryRoot !== false && $existingPath !== false
                    && dirname($existingPath) === $libraryRoot
                    && is_file($existingPath) && is_readable($existingPath)
                    && hash_equals($hash, (string) hash_file('sha256', $existingPath));

                if (!$existingIsVerified) {
                    $this->respond(409, [
                        'success' => false,
                        'error' => 'A matching manifest exists, but its stored GLB could not be verified. Discovery source was retained.',
                        'existing' => is_string($existingFilename) ? $existingFilename : basename($manifestPath),
                        'source_removed' => false,
                    ]);
                    return;
                }

                $sourceRemoved = @unlink($source);
                $this->respond(200, [
                    'success' => true,
                    'already_imported' => true,
                    'message' => 'This exact GLB is already safely stored in the animation library.',
                    'existing' => $existingFilename,
                    'sha256' => $hash,
                    'source_removed' => $sourceRemoved,
                ]);
                return;
            }
        }

        $stem = pathinfo($filename, PATHINFO_FILENAME);
        $safeStem = preg_replace('/[^A-Za-z0-9._-]+/', '-', $stem) ?: 'animation-library';
        $safeStem = trim($safeStem, '.-_') ?: 'animation-library';
        $storedName = $safeStem . '-' . substr($hash, 0, 10) . '.glb';
        $destination = rtrim($libraryDirectory, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . $storedName;
        $temporary = $destination . '.tmp-' . bin2hex(random_bytes(4));
        if (!copy($source, $temporary) || !rename($temporary, $destination)) {
            @unlink($temporary);
            $this->respond(500, ['success' => false, 'error' => 'Could not copy the GLB into permanent library storage.']);
            return;
        }

        $storedHash = hash_file('sha256', $destination);
        if (!is_string($storedHash) || !hash_equals($hash, $storedHash)) {
            @unlink($destination);
            $this->respond(500, ['success' => false, 'error' => 'Permanent library copy verification failed. Discovery source was retained.']);
            return;
        }

        $clips = [];
        foreach (array_slice($metadata['clips'], 0, 500) as $clip) {
            if (!is_array($clip) || !is_string($clip['name'] ?? null)) continue;
            $clips[] = [
                'name' => substr($clip['name'], 0, 160),
                'duration' => is_numeric($clip['duration'] ?? null) ? max(0, min(86400, (float) $clip['duration'])) : 0,
                'tracks' => is_numeric($clip['tracks'] ?? null) ? max(0, min(100000, (int) $clip['tracks'])) : 0,
            ];
        }
        $manifest = [
            'schema_version' => 1,
            'id' => 'anim-' . substr($hash, 0, 16),
            'name' => $stem,
            'original_filename' => $filename,
            'filename' => $storedName,
            'sha256' => $hash,
            'size_bytes' => $size,
            'imported_at' => gmdate('c'),
            'classification' => 'animation_library',
            'classification_method' => 'browser GLTF structural heuristic; GLB header and hash revalidated server-side',
            'skeleton_bones' => max(0, min(10000, (int) ($metadata['boneCount'] ?? 0))),
            'skinned_meshes' => max(0, min(1000, (int) ($metadata['skinnedMeshCount'] ?? 0))),
            'mesh_count' => max(0, min(10000, (int) ($metadata['meshCount'] ?? 0))),
            'track_count' => max(0, min(100000, (int) ($metadata['totalTracks'] ?? 0))),
            'resolved_track_count' => max(0, min(100000, (int) ($metadata['matchedTracks'] ?? 0))),
            'clips' => $clips,
            'validation' => [
                'status' => 'passed',
                'method' => substr((string) ($metadata['validation']['method'] ?? 'browser playback validation'), 0, 200),
                'total_clips' => max(0, min(500, (int) ($metadata['validation']['total_clips'] ?? 0))),
                'passed_clips' => max(0, min(500, (int) ($metadata['validation']['passed_clips'] ?? 0))),
                'failed_clips' => 0,
                'validated_at' => gmdate('c'),
                'compatibility' => 'not_tested',
            ],
        ];
        $manifestPath = rtrim($manifestDirectory, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . $manifest['id'] . '.json';
        $json = json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        if (file_put_contents($manifestPath . '.tmp', $json, LOCK_EX) === false
            || !rename($manifestPath . '.tmp', $manifestPath)) {
            @unlink($manifestPath . '.tmp');
            @unlink($destination);
            $this->respond(500, ['success' => false, 'error' => 'Could not write the animation library manifest.']);
            return;
        }
        $sourceRemoved = @unlink($source);
        $this->respond(201, ['success' => true, 'id' => $manifest['id'], 'name' => $stem,
            'filename' => $storedName, 'clip_count' => count($clips), 'sha256' => $hash,
            'source_removed' => $sourceRemoved]);
    }

    private function respond(int $status, array $payload): void
    {
        http_response_code($status);
        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
}
