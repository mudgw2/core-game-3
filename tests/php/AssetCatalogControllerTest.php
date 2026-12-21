<?php
declare(strict_types=1);

use Core\\Http\\AssetCatalogController;

require dirname(__DIR__, 2) . '/app/Http/AssetCatalogController.php';

$root = sys_get_temp_dir() . '/core-asset-catalog-' . bin2hex(random_bytes(5));
$projectRoot = dirname(__DIR__, 2);
$approvedAvatars = $projectRoot . '/public/assets/models/avatars';
$nested = $approvedAvatars . '/catalog-test-' . bin2hex(random_bytes(3));
$outsideAvatars = $root . '/wrong-avatars';
$objects = $root . '/objects';
$candidates = $root . '/candidates';

mkdir($root, 0777, true);
mkdir($nested, 0777, true);
mkdir($outsideAvatars, 0777, true);
mkdir($objects, 0777, true);
mkdir($candidates, 0777, true);

file_put_contents($approvedAvatars . '/Catalog_Test_Approved.glb', 'glb');
file_put_contents($nested . '/Nested_Not_Approved.glb', 'glb');
file_put_contents($outsideAvatars . '/Wrong_Location.glb', 'glb');
file_put_contents($objects . '/Iron_Crate.glb', 'glb');
file_put_contents($candidates . '/New_Rig.glb', 'glb');

try {
    $sources = [
        [
            'key' => 'avatar',
            'label' => 'Approved avatars',
            'category' => 'avatar',
            'directory' => $approvedAvatars,
            'url_prefix' => '/core-game-3/public/assets/models/avatars',
        ],
        [
            'key' => 'wrong-avatar-source',
            'label' => 'Wrong location',
            'category' => 'avatar',
            'directory' => $outsideAvatars,
            'url_prefix' => '/some-other-location',
        ],
        ['key' => 'object', 'label' => 'Objects', 'category' => 'object', 'directory' => $objects, 'url_prefix' => '/test/objects'],
        ['key' => 'candidate', 'label' => 'Candidates', 'category' => 'candidate', 'directory' => $candidates, 'url_prefix' => '/test/candidates'],
    ];

    $catalog = (new AssetCatalogController($sources))->catalog();
    $byName = [];
    foreach ($catalog as $asset) {
        $byName[$asset['name']] = $asset;
    }

    if (!isset($byName['Catalog Test Approved']) || $byName['Catalog Test Approved']['category'] !== 'avatar') {
        throw new RuntimeException('A direct GLB in the exact approved avatar directory must appear as an avatar.');
    }
    if (isset($byName['Nested Not Approved'])) {
        throw new RuntimeException('Nested avatar-directory GLBs must not appear.');
    }
    if (isset($byName['Wrong Location'])) {
        throw new RuntimeException('A GLB from any other directory must never appear as an avatar.');
    }
    if (($byName['Iron Crate']['category'] ?? null) !== 'object') {
        throw new RuntimeException('Object source category was not preserved.');
    }
    if (($byName['New Rig']['category'] ?? null) !== 'candidate') {
        throw new RuntimeException('Candidate source must remain separate from approved assets.');
    }
    if (($byName['Catalog Test Approved']['url'] ?? null) !== '/core-game-3/public/assets/models/avatars/Catalog_Test_Approved.glb') {
        throw new RuntimeException('Approved avatar URL must use the exact approved directory.');
    }

    echo "Asset catalog approval-boundary tests passed.\\n";
} finally {
    foreach ([
        $approvedAvatars . '/Catalog_Test_Approved.glb',
        $nested . '/Nested_Not_Approved.glb',
        $outsideAvatars . '/Wrong_Location.glb',
        $objects . '/Iron_Crate.glb',
        $candidates . '/New_Rig.glb',
    ] as $file) {
        if (is_file($file)) {
            unlink($file);
        }
    }

    foreach ([$nested, $approvedAvatars, $outsideAvatars, $objects, $candidates, $root] as $directory) {
        if (is_dir($directory) && $directory !== $approvedAvatars) {
            rmdir($directory);
        }
    }
}
