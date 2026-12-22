<?php
declare(strict_types=1);

namespace Core\Http;

use FilesystemIterator;
use SplFileInfo;

final class AssetCatalogController
{
    private const MAX_ASSETS = 300;
    private const APPROVED_AVATAR_URL = '/core-game-3/public/assets/models/avatars';

    private readonly string $projectRoot;

    public function __construct(private readonly array $sources, ?string $projectRoot = null)
    {
        $this->projectRoot = $projectRoot ?? dirname(__DIR__, 2);
    }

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
        $approvedAvatarDirectory = realpath($this->projectRoot . '/public/assets/models/avatars');

        foreach ($this->sources as $source) {
            if (!is_array($source) || !isset(
                $source['key'],
                $source['label'],
                $source['category'],
                $source['directory'],
                $source['url_prefix']
            )) {
                continue;
            }

            $category = (string) $source['category'];
            if (!in_array($category, ['avatar', 'object', 'equipment', 'candidate', 'discovery', 'animation_library'], true)) {
                continue;
            }

            $root = realpath((string) $source['directory']);
            if ($root === false || !is_dir($root) || !is_readable($root)) {
                continue;
            }

            // Avatar approval is represented by physical placement in the one
            // owner-designated approved directory. No other source can supply avatars.
            if ($category === 'avatar' && (
                $approvedAvatarDirectory === false
                || $root !== $approvedAvatarDirectory
                || rtrim((string) $source['url_prefix'], '/') !== self::APPROVED_AVATAR_URL
            )) {
                continue;
            }

            try {
                // Only direct physical GLB files are eligible. Never recurse,
                // follow symlinks, infer categories from filenames, or search elsewhere.
                $iterator = new FilesystemIterator($root, FilesystemIterator::SKIP_DOTS);
                foreach ($iterator as $file) {
                    if (!$file instanceof SplFileInfo || !$file->isFile() || $file->isLink()) {
                        continue;
                    }
                    if (strtolower($file->getExtension()) !== 'glb') {
                        continue;
                    }

                    $realFile = realpath($file->getPathname());
                    if ($realFile === false || dirname($realFile) !== $root) {
                        continue;
                    }

                    $filename = $file->getFilename();
                    $assets[] = [
                        'id' => (string) $source['key'] . ':' . $filename,
                        'name' => $this->displayName(pathinfo($filename, PATHINFO_FILENAME)),
                        'category' => $category,
                        'source' => (string) $source['label'],
                        'url' => rtrim((string) $source['url_prefix'], '/') . '/' . rawurlencode($filename),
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

    private function displayName(string $filename): string
    {
        $name = preg_replace('/[_-]+/', ' ', $filename) ?? $filename;
        return trim(ucwords($name));
    }
}
