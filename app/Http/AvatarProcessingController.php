<?php
declare(strict_types=1);

namespace Core\Http;

final class AvatarProcessingController
{
    public function __construct(private readonly array $config) {}

    public function preflight(): void
    {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');

        $candidateDirectory = '';
        foreach (($this->config['asset_sources'] ?? []) as $source) {
            if (($source['category'] ?? '') === 'candidate') {
                $candidateDirectory = (string) ($source['directory'] ?? '');
                break;
            }
        }
        $exists = $candidateDirectory !== '' && is_dir($candidateDirectory) && is_readable($candidateDirectory);
        $writable = $exists && is_writable($candidateDirectory);
        $checks = [
            'candidate_directory' => ['available' => $exists, 'writable' => $writable],
            'retarget_export' => ['implemented' => true, 'engine' => 'Three.js r188'],
            'server_save' => ['implemented' => true, 'same_origin_only' => true, 'glb_validation' => true],
        ];
        $blockers = [];
        if (!$exists) $blockers[] = 'The configured candidate directory is missing or unreadable.';
        elseif (!$writable) $blockers[] = 'The web-server user cannot write to the candidate directory.';

        echo json_encode([
            'ready' => $writable,
            'can_process' => $writable,
            'checks' => $checks,
            'blockers' => $blockers,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
    }
}
