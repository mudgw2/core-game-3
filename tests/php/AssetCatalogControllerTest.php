<?php
declare(strict_types=1);

use Core\\Http\\AssetCatalogController;

require dirname(__DIR__, 2) . '/app/Http/AssetCatalogController.php';

$root = sys_get_temp_dir() . '/core-asset-catalog-' . bin2hex(random_bytes(5));
$avatars = $root . '/avatars';
$nested = $avatars . '/archive';
$objects = $root . '/objects';
$candidates = $root . '/candidates';
mkdir($nested, 0777, true);
mkdir($objects, 0777, true);
mkdir($candidates, 0777, true);

file_put_contents($avatars . '/Elf_Male.glb', 'glb');
file_put_contents($nested . '/Old_Elf.glb', 'glb');
file_put_contents($objects . '/Iron_Crate.glb', 'glb');
file_put_contents($candidates . '/New_Rig.glb', 'glb');
file_put_contents($avatars . '/ignore.txt', 'not a model');

try {
    $sources = [
        ['key' => 'avatar', 'label' => 'Approved avatars', 'category' => 'avatar', 'directory' => $avatars, 'url_prefix' => '/test/avatars'],
        ['key' => 'object', 'label' => 'Objects', 'category' => 'object', 'directory' => $objects, 'url_prefix' => '/test/objects'],
        ['key' => 'candidate', 'label' => 'Candidates', 'category' => 'candidate', 'directory' => $candidates, 'url_prefix' => '/test/candidates'],
    ];

    $catalog = (new AssetCatalogController($sources))->catalog();
    if (count($catalog) !== 3) {
        throw new RuntimeException('Catalog must include only the three GLBs directly inside configured source directories.');
    }

    $byName = [];
    foreach ($catalog as $asset) $byName[$asset['name']] = $asset;

    if (($byName['Elf Male']['category'] ?? null) !== 'avatar') {
        throw new RuntimeException('Direct avatar-directory GLB was not categorized as an avatar.');
    }
    if (isset($byName['Old Elf'])) {
        throw new RuntimeException('Nested avatar GLB must not be included.');
    }
    if (($byName['Iron Crate']['category'] ?? null) !== 'object') {
        throw new RuntimeException('Object source category was not preserved.');
    }
    if (($byName['New Rig']['category'] ?? null) !== 'candidate') {
        throw new RuntimeException('Candidate source was not kept separate.');
    }
    if (($byName['New Rig']['url'] ?? null) !== '/test/candidates/New_Rig.glb') {
        throw new RuntimeException('Candidate URL was not constructed as expected.');
    }

    echo "Asset catalog direct-directory tests passed.\n";
} finally {
    foreach ([
        $avatars . '/Elf_Male.glb',
        $nested . '/Old_Elf.glb',
        $avatars . '/ignore.txt',
        $objects . '/Iron_Crate.glb',
        $candidates . '/New_Rig.glb',
    ] as $file) if (is_file($file)) unlink($file);

    rmdir($nested);
    rmdir($avatars);
    rmdir($objects);
    rmdir($candidates);
    rmdir($root);
}
