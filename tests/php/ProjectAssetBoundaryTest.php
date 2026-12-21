<?php
declare(strict_types=1);

$projectRoot = dirname(__DIR__, 2);
$config = require $projectRoot . '/config/app.php';

$assert = static function (bool $condition, string $message): void {
    if (!$condition) {
        throw new RuntimeException($message);
    }
};

$assert(
    str_starts_with($config['avatar_asset'], '/core-game-3/'),
    'The default avatar URL must remain inside CORE 3.0.'
);
$assert(
    !str_contains($config['avatar_asset'], '/core-game/'),
    'The default avatar must not reference CORE 2.0.'
);

foreach ($config['asset_sources'] as $source) {
    $directory = realpath($source['directory']);
    $root = realpath($projectRoot);
    $assert(
        $directory !== false && $root !== false
            && ($directory === $root || str_starts_with($directory, $root . DIRECTORY_SEPARATOR)),
        'Asset source "' . $source['key'] . '" resolves outside the CORE 3.0 project.'
    );
    $assert(
        str_starts_with($source['url_prefix'], '/core-game-3/'),
        'Asset source "' . $source['key'] . '" URL must remain inside CORE 3.0.'
    );
}

echo "CORE 3.0 asset boundary tests passed.\n";
