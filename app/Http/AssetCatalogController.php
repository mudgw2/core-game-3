<?php
declare(strict_types=1);

namespace Core\Http;

use FilesystemIterator;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

final class AssetCatalogController
{
    private const MAX_ASSETS = 300;

    public function __construct(private readonly array $sources) {}

    public function show(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');

        echo json_encode([
            'assets' => $this->catalog(),
            'limit' => self::MAX_ASSETS,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
    }

    public function catalog(): array
    {
        $assets = [];

        foreach ($this->sources as $source) {
            if (!is_array($source) || !isset($source['key'], $source['label'], $source['directory'], $source['url_prefix'])) {
                continue;
            }

            $root = realpath((string) $source['directory']);
            if ($root === false || !is_dir($root) || !is_readable($root)) {
                continue;
            }

            try {
                $iterator = new RecursiveIteratorIterator(
                    new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS)
                );

                foreach ($iterator as $file) {
                    if (!$file instanceof SplFileInfo || !$file->isFile() || $file->isLink()) {
                        continue;
                    }
                    if (strtolower($file->getExtension()) !== 'glb') {
                        continue;
                    }

                    $realFile = realpath($file->getPathname());
                    if ($realFile === false || !str_starts_with($realFile, $root . DIRECTORY_SEPARATOR)) {
                        continue;
                    }

                    $relative = str_replace(DIRECTORY_SEPARATOR, '/', substr($realFile, strlen($root) + 1));
                    $segments = array_map('rawurlencode', explode('/', $relative));
                    $category = $this->categoryFor($relative);
                    $assets[] = [
                        'id' => (string) $source['key'] . ':' . $relative,
                        'name' => $this->displayName(pathinfo($relative, PATHINFO_FILENAME)),
                        'category' => $category,
                        'source' => (string) $source['label'],
                        'url' => rtrim((string) $source['url_prefix'], '/') . '/' . implode('/', $segments),
                        'size_bytes' => $file->getSize(),
                    ];

                    if (count($assets) >= self::MAX_ASSETS) {
                        break 2;
                    }
                }
            } catch (\UnexpectedValueException $exception) {
                error_log('CORE asset catalog scan failed: ' . $exception->getMessage());
            }
        }

        usort($assets, static fn(array $a, array $b): int =>
            [$a['category'], strtolower($a['name']), $a['source']]
            <=> [$b['category'], strtolower($b['name']), $b['source']]
        );

        return $assets;
    }

    private function categoryFor(string $relativePath): string
    {
        $path = strtolower(str_replace('\\', '/', $relativePath));
        if (preg_match('~(^|/)(avatar|avatars|character|characters)(/|$)~', $path)) {
            return 'avatar';
        }
        if (preg_match('~(^|/)(equipment|gear|weapons|armor|armour)(/|$)~', $path)) {
            return 'equipment';
        }
        return 'object';
    }

    private function displayName(string $filename): string
    {
        $name = preg_replace('/[_-]+/', ' ', $filename) ?? $filename;
        return trim(ucwords($name));
    }
}
