<?php
declare(strict_types=1);

$projectRoot = dirname(__DIR__, 2);
$config = require $projectRoot . '/config/app.php';

$assert = static function (bool $condition, string $message): void {
    if (!$condition) {
        throw new RuntimeException($message);
    }
};

$avatarDirectory = realpath($projectRoot . '/public/assets/models/avatars');
$assert(
    $config['asset_sources'][0]['directory'] === $projectRoot . '/public/assets/models/avatars',
    'The approved avatar catalog must scan only public/assets/models/avatars.'
);
$assert(
    $config['asset_sources'][0]['category'] === 'avatar',
    'The approved avatar source must explicitly classify its contents as avatars.'
);
$assert(
    $config['avatar_asset'] === null || str_starts_with(
        $config['avatar_asset'],
        '/core-game-3/public/assets/models/avatars/'
    ),
    'The default avatar must come only from the approved CORE 3.0 avatar directory.'
);
$approvedFiles = glob($projectRoot . '/public/assets/models/avatars/*.glb') ?: [];
$assert(
    ($config['avatar_asset'] === null) === ($approvedFiles === []),
    'A default avatar must exist if and only if an approved avatar GLB exists.'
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

echo "CORE 3.0 asset boundary and approved-avatar tests passed.\n";
