<?php
declare(strict_types=1);
$root=dirname(__DIR__);
$files=['/index.php','/app/Core/Logger.php','/app/Core/Bootstrap.php','/app/Http/DiagnosticsController.php','/app/Http/GameController.php','/config/app.php','/app/Views/game.php'];
$failed=[];
foreach($files as $file){$out=[];$status=0;exec(escapeshellarg(PHP_BINARY).' -l '.escapeshellarg($root.$file).' 2>&1',$out,$status);if($status!==0)$failed[]=$file.': '.implode("\n",$out);}
if($failed){fwrite(STDERR,implode("\n\n",$failed)."\n");exit(1);}
echo 'PHP syntax checks passed for '.count($files)." files.\n";
