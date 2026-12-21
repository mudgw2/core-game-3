<?php
declare(strict_types=1);
require dirname(__DIR__, 2) . '/app/Http/AssetCatalogController.php';
use Core\Http\AssetCatalogController;
$root = sys_get_temp_dir() . '/core-asset-catalog-' . bin2hex(random_bytes(5));
mkdir($root);mkdir($root . '/avatars');mkdir($root . '/objects');mkdir($root . '/candidates');
file_put_contents($root . '/avatars/Elf_Male.glb', 'glb');
file_put_contents($root . '/objects/Iron_Crate.glb', 'glb');
file_put_contents($root . '/candidates/New_Rig.glb', 'glb');
file_put_contents($root . '/objects/ignore.txt', 'not a model');
try {
 $sources=[
  ['key'=>'test','label'=>'Test source','directory'=>$root,'url_prefix'=>'/test/models'],
  ['key'=>'candidate','label'=>'Candidates','directory'=>$root.'/candidates','url_prefix'=>'/test/candidates']
 ];
 $catalog=(new AssetCatalogController($sources))->catalog();
 if(count($catalog)!==3)throw new RuntimeException('Catalog should include exactly three GLB files.');
 $byName=[];foreach($catalog as $asset)$byName[$asset['name']]=$asset;
 if(($byName['Elf Male']['category']??null)!=='avatar')throw new RuntimeException('Character folder was not categorized as an avatar.');
 if(($byName['Iron Crate']['category']??null)!=='object')throw new RuntimeException('Object folder was not categorized as an object.');
 if(($byName['New Rig']['category']??null)!=='candidate')throw new RuntimeException('Candidate source was not kept separate.');
 if(($byName['New Rig']['url']??null)!=='/test/candidates/New_Rig.glb')throw new RuntimeException('Candidate URL was not constructed as expected.');
 echo "Asset catalog tests passed.\n";
} finally {
 foreach([$root.'/avatars/Elf_Male.glb',$root.'/objects/Iron_Crate.glb',$root.'/objects/ignore.txt',$root.'/candidates/New_Rig.glb'] as $file)if(is_file($file))unlink($file);
 rmdir($root.'/avatars');rmdir($root.'/objects');rmdir($root.'/candidates');rmdir($root);
}
