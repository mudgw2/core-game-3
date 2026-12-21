<?php
declare(strict_types=1);
namespace Core\Http;

final class GameController
{
    public function __construct(private readonly array $config) {}

    public function show(): void
    {
        header('Content-Type: text/html; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: same-origin');
        require dirname(__DIR__) . '/Views/game.php';
    }
}
