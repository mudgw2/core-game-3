<?php
declare(strict_types=1);
return [
    'build' => '0.1.0-dev',
    'environment' => 'development',
    'log_directory' => getenv('CORE_LOG_DIRECTORY') ?: '/var/lib/core-game-3/logs',
    'avatar_asset' => '/core-game/assets/models/characters/core-humanoid.glb',
    'three_version' => '0.188.0',
];
