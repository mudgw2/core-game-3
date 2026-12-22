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

// Candidate GLBs live alongside the public application assets.
$candidateDirectory = $projectRoot . '/public/assets/model-candidates';
$animationDiscoveryDirectory = $projectRoot . '/public/assets/animation-discovery';
$animationLibraryDirectory = $projectRoot . '/public/assets/animations/libraries';
$animationManifestDirectory = $projectRoot . '/public/assets/animations/manifests';

return [
    'build' => '0.3.0-dev',
    'environment' => 'development',
    'log_directory' => getenv('CORE_LOG_DIRECTORY') ?: '/var/lib/core-game-3/logs',
    // Private application diagnostics stay inside the project and are excluded by .gitignore.
    'avatar_bind_diagnostic_directory' => $projectRoot . '/storage/logs/avatar-bind-diagnostics',
    // Only approved assets in this directory can be selected as the default avatar.
    // There is deliberately no candidate or cross-project fallback.
    'avatar_asset' => $defaultAvatar,
    'avatar_forward_axis' => 'positive-z',
    'asset_catalog_endpoint' => '/core-game-3/assets.php',
    'animation_import_endpoint' => '/core-game-3/animation-library-import.php',
    'asset_sources' => [
        [
            'key' => 'avatar',
            'label' => 'APPROVED AVATARS',
            'category' => 'avatar',
            'directory' => $avatarDirectory,
            'url_prefix' => '/core-game-3/public/assets/models/avatars',
        ],
        [
            'key' => 'animation-library',
            'label' => 'IMPORTED ANIMATION LIBRARIES',
            'category' => 'animation_library',
            'directory' => $animationLibraryDirectory,
            'url_prefix' => '/core-game-3/public/assets/animations/libraries',
        ],
        [
            'key' => 'animation-discovery',
            'label' => 'ANIMATION DISCOVERY',
            'category' => 'discovery',
            'directory' => $animationDiscoveryDirectory,
            'url_prefix' => '/core-game-3/public/assets/animation-discovery',
        ],
        [
            'key' => 'candidate',
            'label' => 'UNAPPROVED CANDIDATES',
            'category' => 'candidate',
            'directory' => $candidateDirectory,
            'url_prefix' => '/core-game-3/public/assets/model-candidates',
        ],
    ],
    'animation_discovery_directory' => $animationDiscoveryDirectory,
    'animation_library_directory' => $animationLibraryDirectory,
    'animation_manifest_directory' => $animationManifestDirectory,
    'three_version' => '0.188.0',
];
