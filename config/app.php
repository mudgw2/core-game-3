<?php
declare(strict_types=1);

$webRoot = dirname(__DIR__, 2);

return [
    'build' => '0.3.0-dev',
    'environment' => 'development',
    'log_directory' => getenv('CORE_LOG_DIRECTORY') ?: '/var/lib/core-game-3/logs',
    'avatar_asset' => '/core-game/assets/models/characters/core-humanoid.glb',
    // Runtime movement uses local -Z as forward. The current CORE 2 humanoid
    // and candidate GLBs in this workbench are authored facing local +Z.
    'avatar_forward_axis' => 'positive-z',
    'asset_catalog_endpoint' => '/core-game-3/assets.php',
    'asset_sources' => [
        [
            'key' => 'core3',
            'label' => 'CORE 3.0',
            'directory' => $webRoot . '/core-game-3/public/assets/models',
            'url_prefix' => '/core-game-3/public/assets/models',
        ],
        [
            'key' => 'candidate',
            'label' => 'UNAPPROVED CANDIDATES',
            'directory' => $webRoot . '/core-game-3/public/assets/model-candidates',
            'url_prefix' => '/core-game-3/public/assets/model-candidates',
        ],
        [
            'key' => 'core2',
            'label' => 'CORE 2.0 · read only',
            'directory' => $webRoot . '/core-game/assets/models',
            'url_prefix' => '/core-game/assets/models',
        ],
    ],
    'three_version' => '0.188.0',
];
