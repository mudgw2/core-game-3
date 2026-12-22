<?php
declare(strict_types=1);

namespace Core\\Http;

final class RoadmapController
{
    public function __construct(private readonly string $root) {}

    public function show(): void
    {
        $path = $this->root . '/data/development-roadmap.json';
        $roadmap = ['title' => 'CORE 3.0 Development Roadmap', 'updated' => '', 'items' => []];
        if (is_file($path) && is_readable($path)) {
            $decoded = json_decode((string) file_get_contents($path), true);
            if (is_array($decoded) && isset($decoded['items']) && is_array($decoded['items'])) {
                $roadmap = array_merge($roadmap, $decoded);
            }
        }
        header('Content-Type: text/html; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store');
        require $this->root . '/app/Views/roadmap.php';
    }
}
