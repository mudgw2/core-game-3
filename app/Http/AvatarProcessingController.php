<?php
declare(strict_types=1);

namespace Core\\Http;

final class AvatarProcessingController
{
    public function __construct(private readonly array $config) {}

    public function preflight(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');

        $checks = [];
        $blockers = [];
        $blender = getenv('CORE_BLENDER_BIN') ?: '';
        $blenderAvailable = $blender !== '' && is_file($blender) && is_executable($blender);
        $checks['blender'] = ['configured' => $blender !== '', 'available' => $blenderAvailable];
        if (!$blenderAvailable) {
            $blockers[] = $blender === ''
                ? 'CORE_BLENDER_BIN is not configured on the PHP server.'
                : 'The configured CORE_BLENDER_BIN does not point to an executable file.';
        }

        $candidateDirectory = '';
        foreach (($this->config['asset_sources'] ?? []) as $source) {
            if (($source['category'] ?? '') === 'candidate') {
                $candidateDirectory = (string) ($source['directory'] ?? '');
                break;
            }
        }
        $candidateExists = $candidateDirectory !== '' && is_dir($candidateDirectory) && is_readable($candidateDirectory);
        $candidateWritable = $candidateExists && is_writable($candidateDirectory);
        $checks['candidate_directory'] = ['available' => $candidateExists, 'writable' => $candidateWritable];
        if (!$candidateExists) {
            $blockers[] = 'The configured candidate directory is missing or unreadable.';
        } elseif (!$candidateWritable) {
            $blockers[] = 'The web-server user cannot write to the candidate directory.';
        }

        $avatarDirectory = '';
        foreach (($this->config['asset_sources'] ?? []) as $source) {
            if (($source['category'] ?? '') === 'avatar') {
                $avatarDirectory = (string) ($source['directory'] ?? '');
                break;
            }
        }
        $coreSource = $avatarDirectory !== '' ? $avatarDirectory . '/core-humanoid.glb' : '';
        $sourceAvailable = $coreSource !== '' && is_file($coreSource) && is_readable($coreSource);
        $checks['core_humanoid_source'] = ['available' => $sourceAvailable];
        if (!$sourceAvailable) {
            $blockers[] = 'The approved core-humanoid.glb source was not found at the expected avatar path.';
        }

        // Checks only: this endpoint never launches a process or changes a GLB.
        $checks['retarget_worker'] = ['implemented' => false];
        $blockers[] = 'The secure retarget/export worker is not implemented yet; no candidate files will be changed.';

        echo json_encode([
            'ready' => $blenderAvailable && $candidateWritable && $sourceAvailable,
            'can_process' => false,
            'checks' => $checks,
            'blockers' => $blockers,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
    }
}
