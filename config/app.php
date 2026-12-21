<?php
declare(strict_types=1);

$projectRoot = dirname(__DIR__);
$avatarDirectory = $projectRoot . '/public/assets/models/avatars';
$approvedAvatars = glob($avatarDirectory . '/*.glb') ?: [];
sort($approvedAvatars, SORT_NATURAL | SORT_FLAG_CASE);
$defaultAvatar = null;
if ($approvedAvatars !== []) {
    $defaultAvatar = '/core-game-3/public/assets/models/avatars/' . rawurlencode(basename($approvedAvatars[0]));
}

return [
    'build' => '0.3.0-dev',
    'environment' => 'development',
    'log_directory' => getenv('CORE_LOG_DIRECTORY') ?: '/var/lib/core-game-3/logs',
    // Only approved assets in this directory can be selected as the default avatar.
    // There is deliberately no candidate or cross-project fallback.
    'avatar_asset' => $defaultAvatar,
    'avatar_forward_axis' => 'positive-z',
    'asset_catalog_endpoint' => '/core-game-3/assets.php',
    'asset_sources' => [
        [
            'key' => 'avatar',
            'label' => 'APPROVED AVATARS',
            'category' => 'avatar',
            'directory' => $avatarDirectory,
            'url_prefix' => '/core-game-3/public/assets/models/avatars',
        ],
        [
            'key' => 'object',
            'label' => 'OBJECTS',
            'category' => 'object',
            'directory' => $projectRoot . '/public/assets/models/objects',
            'url_prefix' => '/core-game-3/public/assets/models/objects',
        ],
        [
            'key' => 'equipment',
            'label' => 'EQUIPMENT',
            'category' => 'equipment',
            'directory' => $projectRoot . '/public/assets/models/equipment',
            'url_prefix' => '/core-game-3/public/assets/models/equipment',
        ],
        [
            'key' => 'candidate',
            'label' => 'UNAPPROVED CANDIDATES',
            'category' => 'candidate',
            'directory' => $projectRoot . '/public/assets/model-candidates',
            'url_prefix' => '/core-game-3/public/assets/model-candidates',
        ],
    ],
    'three_version' => '0.188.0',
];
