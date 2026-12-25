<?php
declare(strict_types=1);
$root=dirname(__DIR__);
$files=[
 '/index.php','/dev/celestial/index.php','/app/Views/celestial-dev.php','/assets.php','/avatar-processing-save.php','/app/Core/Logger.php','/app/Core/Bootstrap.php',
 '/app/Http/DiagnosticsController.php','/app/Http/AssetCatalogController.php','/app/Http/EnvironmentWorldDataController.php',
 '/app/Modules/Universe/UniverseGenerator.php','/app/Modules/Universe/CelestialSystemGenerator.php','/app/Modules/Universe/WorldGenerator.php',
 '/app/Modules/Universe/WorldEnvironmentProfile.php','/app/Modules/Universe/PlanetaryEnvironmentBuilder.php','/app/Modules/Universe/PlanetaryGeographyGenerator.php',
 '/app/Modules/Universe/PlanetaryTerrainGenerator.php','/app/Modules/Universe/PlanetaryClimateGenerator.php',
 '/app/Http/GameController.php','/app/Http/AvatarProcessingController.php','/app/Http/CelestialSystemController.php',
 '/app/Http/CandidateAnimationSaveController.php','/config/app.php','/app/Views/game.php'
];
$failed=[];
$phpOutput=[];
foreach($files as $file){$out=[];$status=0;exec(escapeshellarg(PHP_BINARY).' -l '.escapeshellarg($root.$file).' 2>&1',$out,$status);
 if($status!==0)$failed[]=$file.': '.implode("\n",$out);}
foreach (['AssetCatalogControllerTest.php', 'CandidateAnimationSaveControllerTest.php', 'ProjectAssetBoundaryTest.php', 'EnvironmentWorldDataControllerTest.php', 'PlanetaryGenerationTest.php', 'CelestialSystemGenerationTest.php'] as $test) {
 $phpTestOutput=[];$phpTestStatus=0;
 exec(escapeshellarg(PHP_BINARY).' '.escapeshellarg($root.'/tests/php/'.$test).' 2>&1',$phpTestOutput,$phpTestStatus);
 if($phpTestStatus!==0)$failed[]=$test.' failed: '.implode("\n",$phpTestOutput);
 else $phpOutput[$test]=$phpTestOutput;
}
$nodeOutput=[];$nodeStatus=0;
$nodeCommand='node --test '.escapeshellarg($root.'/tests/js/PlayerAnimationController.test.mjs').' '.escapeshellarg($root.'/tests/js/PlayerController.test.mjs').' '.escapeshellarg($root.'/tests/js/AvatarOrientation.test.mjs').' '.escapeshellarg($root.'/tests/js/SphericalTerrain.test.mjs').' '.escapeshellarg($root.'/tests/js/EnvironmentWorldContract.test.mjs').' 2>&1';
exec($nodeCommand,$nodeOutput,$nodeStatus);
if($nodeStatus!==0)$failed[]="JavaScript tests failed: ".implode("\n",$nodeOutput);
$jsFiles=[
 '/public/assets/js/main.js','/public/assets/js/core/GameRuntime.js',
 '/public/assets/js/world/World.js','/public/assets/js/assets/AvatarLoader.js','/public/assets/js/assets/AvatarOrientation.js',
 '/public/assets/js/assets/AssetBrowser.js','/public/assets/js/assets/CandidateAnimationProcessor.js','/public/assets/js/assets/GLBInspector.js',
 '/public/assets/js/assets/ObjectPreviewLoader.js','/public/assets/js/player/PlayerController.js',
 '/public/assets/js/player/PlayerAnimationController.js','/public/assets/js/camera/FollowCamera.js',
 '/public/assets/js/environment/SphericalTerrain.js','/public/assets/js/environment/EnvironmentRuntime.js',
 '/public/assets/js/environment/EnvironmentBootstrap.js','/public/assets/js/environment/EnvironmentWorldContract.js',
 '/public/assets/js/celestial/CelestialBootstrap.js'
];
foreach($jsFiles as $file){$out=[];$status=0;exec('node --check '.escapeshellarg($root.$file).' 2>&1',$out,$status);
 if($status!==0)$failed[]=$file.': '.implode("\n",$out);}
if($failed){fwrite(STDERR,implode("\n\n",$failed)."\n");exit(1);}
echo 'PHP syntax checks passed for '.count($files)." files.\n";
foreach ($phpOutput as $output) echo implode("\n",$output)."\n";
echo implode("\n",$nodeOutput)."\n";
echo 'JavaScript syntax checks passed for '.count($jsFiles)." files.\n";
