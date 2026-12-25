<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

use RuntimeException;
use JsonException;

final class CelestialSystemRepository
{
    private string $directory;

    public function __construct(string $projectRoot)
    {
        $this->directory = rtrim($projectRoot, DIRECTORY_SEPARATOR)
            . DIRECTORY_SEPARATOR . 'storage'
            . DIRECTORY_SEPARATOR . 'universes'
            . DIRECTORY_SEPARATOR . 'celestial-systems';
    }

    public function save(array $systemData): array
    {
        $recordId = (string)($systemData['system']['id'] ?? '');
        if (!preg_match('/^sys_[a-f0-9]{16}$/D', $recordId)) {
            throw new RuntimeException('Generated system has an invalid canonical identity.');
        }
        if (!isset($systemData['generator'], $systemData['universe']['id'], $systemData['system']['seed'])) {
            throw new RuntimeException('Generated system is missing required provenance.');
        }

        if (!is_dir($this->directory) && !mkdir($this->directory, 0770, true) && !is_dir($this->directory)) {
            throw new RuntimeException('Unable to create the celestial-system storage directory.');
        }

        $path = $this->pathFor($recordId);
        $previous = is_file($path) ? $this->readFile($path) : null;
        $now = gmdate('c');
        $record = [
            'record_schema_version' => 1,
            'record_id' => $recordId,
            'created_at' => $previous['created_at'] ?? $now,
            'updated_at' => $now,
            'universe_id' => $systemData['universe']['id'],
            'system_id' => $recordId,
            'generator_version' => $systemData['generator'],
            'data' => $systemData,
        ];

        try {
            $json = json_encode($record, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . PHP_EOL;
        } catch (JsonException $error) {
            throw new RuntimeException('Unable to encode the canonical celestial-system record.', 0, $error);
        }

        $temporary = tempnam($this->directory, '.celestial-');
        if ($temporary === false) {
            throw new RuntimeException('Unable to create a temporary celestial-system record.');
        }

        try {
            if (file_put_contents($temporary, $json, LOCK_EX) === false) {
                throw new RuntimeException('Unable to write the celestial-system record.');
            }
            if (!rename($temporary, $path)) {
                throw new RuntimeException('Unable to publish the celestial-system record.');
            }
        } finally {
            if (is_file($temporary)) unlink($temporary);
        }

        return $record;
    }

    public function load(string $recordId): array
    {
        if (!preg_match('/^sys_[a-f0-9]{16}$/D', $recordId)) {
            throw new RuntimeException('Invalid celestial-system record ID.');
        }
        $path = $this->pathFor($recordId);
        if (!is_file($path)) {
            throw new RuntimeException('Saved celestial-system record was not found.');
        }
        return $this->readFile($path);
    }

    private function pathFor(string $recordId): string
    {
        return $this->directory . DIRECTORY_SEPARATOR . $recordId . '.json';
    }

    private function readFile(string $path): array
    {
        $contents = file_get_contents($path);
        if ($contents === false) {
            throw new RuntimeException('Unable to read the celestial-system record.');
        }
        try {
            $record = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $error) {
            throw new RuntimeException('Saved celestial-system record contains invalid JSON.', 0, $error);
        }
        if (!is_array($record) || ($record['record_schema_version'] ?? null) !== 1 || !is_array($record['data'] ?? null)) {
            throw new RuntimeException('Saved celestial-system record has an unsupported schema.');
        }
        return $record;
    }
}
