<?php
declare(strict_types=1);
namespace Core\Core;

final class Logger
{
    public function __construct(private readonly string $directory) {}

    public function write(string $severity, string $subsystem, string $event, string $operation, string $correlationId, array $context = [], ?float $elapsedMs = null): bool
    {
        $record = [
            'timestamp' => gmdate('c'), 'severity' => $severity, 'subsystem' => $subsystem,
            'event' => $event, 'operation' => $operation, 'correlation_id' => $correlationId,
            'elapsed_ms' => $elapsedMs, 'context' => $context,
        ];
        try {
            if (!is_dir($this->directory) || !is_writable($this->directory)) {
                throw new \RuntimeException('Private application log directory is missing or not writable.');
            }
            $line = json_encode($record, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES) . PHP_EOL;
            $handle = fopen($this->directory . '/application.jsonl', 'ab');
            if ($handle === false) throw new \RuntimeException('Unable to open application log file.');
            try {
                if (!flock($handle, LOCK_EX)) throw new \RuntimeException('Unable to acquire application log lock.');
                $written = fwrite($handle, $line);
                fflush($handle);
                flock($handle, LOCK_UN);
                if ($written !== strlen($line)) throw new \RuntimeException('Incomplete application log write.');
            } finally {
                fclose($handle);
            }
            return true;
        } catch (\Throwable $exception) {
            error_log('CORE logging failure: ' . $exception->getMessage());
            return false;
        }
    }
}
