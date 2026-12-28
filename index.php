<?php
declare(strict_types=1);
require_once __DIR__ . '/app/Core/Logger.php';
require_once __DIR__ . '/app/Core/Bootstrap.php';
require_once __DIR__ . '/app/Http/DiagnosticsController.php';
require_once __DIR__ . '/app/Http/AssetCatalogController.php';
require_once __DIR__ . '/app/Http/AvatarProcessingController.php';
require_once __DIR__ . '/app/Http/AvatarBindDiagnosticController.php';
require_once __DIR__ . '/app/Http/AnimationLibraryImportController.php';
require_once __DIR__ . '/app/Http/CandidateAnimationSaveController.php';
require_once __DIR__ . '/app/Http/CandidateDeleteController.php';
require_once __DIR__ . '/app/Http/RoadmapController.php';
require_once __DIR__ . '/app/Http/CelestialSystemController.php';
require_once __DIR__ . '/app/Http/WaterConfigController.php';
require_once __DIR__ . '/app/Modules/Universe/UniverseGenerator.php';
require_once __DIR__ . '/app/Modules/Universe/CelestialSystemGenerator.php';
require_once __DIR__ . '/app/Modules/Universe/WorldGenerator.php';
require_once __DIR__ . '/app/Http/GameController.php';
\Core\Core\Bootstrap::run(__DIR__);
