<?php
declare(strict_types=1);

require dirname(__DIR__, 2) . '/app/Http/AssetCatalogController.php';

use Core\Http\AssetCatalogController;

$root = sys_get_temp_dir() . '/core-asset-catalog-' . bin2hex(random_bytes(5));
mkdir($root);
mkdir($root . '/avatars');
mkdir($root . '/objects', 0755);
file_put_contents($root . '/avatars/Elf_Male.glb', 'glb');
file_put_contents($root . '/objects/Iron_Crate.glb', 'glb');
file_put_contents($root . '/objects/ignore.txt', 'not a model');

try {
    $catalog = (new AssetCatalogController([[
        'key' => 'test',
        'label' => 'Test source',
        'directory' => $root,
        'url_prefix' => '/test/models',
    ]]))->catalog();

    if (count($catalog) !== 2) {
        throw new RuntimeException('Catalog should include exactly two GLB files.');
    }
    $byName = [];
    foreach ($catalog as $asset) $byName[$asset['name']] = $asset;
    if (($byName['Elf Male']['category'] ?? null) !== 'avatar') {
        throw new RuntimeException('Character folder was not categorized as an avatar.');
    }
    if (($byName['Iron Crate']['category'] ?? null) !== 'object') {
        throw new RuntimeException('Object folder was not categorized as an object.');
    }
    if (($byName['Elf Male']['url'] ?? null) !== '/test/models/avatars/Elf_Male.glb') {
        throw new RuntimeException('Catalog URL was not constructed as expected.');
    }
    echo "Asset catalog tests passed.\n";
} finally {
    foreach ([$root . '/avatars/Elf_Male.glb', $root . '/objects/Iron_Crate.glb', $root . '/objects/ignore.txt'] as $file) {
        if (is_file($file)) unlink($file);
    }
    rmdir($root . '/avatars');
    rmdir($root . '/objects');
    rmdir($root);
}
