<?php
declare(strict_types=1);

$projectRoot = dirname(__DIR__);

return [
    'build' => '0.3.0-dev',
    'environment' => 'development',
    'log_directory' => getenv('CORE_LOG_DIRECTORY') ?: '/var/lib/core-game-3/logs',
    // The approved avatar directory is currently empty. Use the existing
    // CORE 3.0 candidate as the workbench bootstrap avatar until one is approved.
    'avatar_asset' => '/core-game-3/public/assets/model-candidates/Elf_Male.glb',
    'avatar_forward_axis' => 'positive-z',
    'asset_catalog_endpoint' => '/core-game-3/assets.php',
    'asset_sources' => [
        [
            'key' => 'core3',
            'label' => 'CORE 3.0',
            'directory' => $projectRoot . '/public/assets/models',
            'url_prefix' => '/core-game-3/public/assets/models',
        ],
        [
            'key' => 'candidate',
            'label' => 'UNAPPROVED CANDIDATES',
            'directory' => $projectRoot . '/public/assets/model-candidates',
            'url_prefix' => '/core-game-3/public/assets/model-candidates',
        ],
    ],
    'three_version' => '0.188.0',
];
