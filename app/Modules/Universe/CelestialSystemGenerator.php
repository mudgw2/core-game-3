<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

use InvalidArgumentException;

/**
 * Deterministic CORE natural-system prototype.
 *
 * This is deliberately not presented as a Mongoose Traveller 2e table
 * implementation. Traveller rules integration is a separate, auditable layer.
 */
final class CelestialSystemGenerator
{
    public const GENERATOR_VERSION = 'CORE-NATURAL-SYSTEM-0.1.0';

    private function value(string $seed, string $key, int $min, int $max): int
    {
        $hex = substr(hash('sha256', $seed . "\n" . $key), 0, 8);
        return $min + (hexdec($hex) % ($max - $min + 1));
    }

    private function pick(string $seed, string $key, array $values): mixed
    {
        return $values[$this->value($seed, $key, 0, count($values) - 1)];
    }

    public function generate(string $seed, int $systemOrdinal = 1): array
    {
        $seed = trim($seed);
        if ($seed === '' || strlen($seed) > 120) {
            throw new InvalidArgumentException('Seed must contain 1–120 characters.');
        }
        if ($systemOrdinal < 1 || $systemOrdinal > 100) {
            throw new InvalidArgumentException('System number must be between 1 and 100.');
        }

        $universe = (new UniverseGenerator())->generate($seed);
        $system = $universe['systems'][$systemOrdinal - 1] ?? null;
        if ($system === null) {
            throw new InvalidArgumentException('The requested system does not exist.');
        }

        $systemSeed = $system['seed'];
        $spectral = $system['star']['spectral_class'] ?? 'G';
        $starData = [
            'O' => ['temperature_k' => [30000, 50000], 'radius_solar' => [6, 15], 'mass_solar' => [16, 40], 'luminosity_solar' => [30000, 100000]],
            'B' => ['temperature_k' => [10000, 30000], 'radius_solar' => [2, 6], 'mass_solar' => [2.1, 16], 'luminosity_solar' => [25, 30000]],
            'A' => ['temperature_k' => [7500, 10000], 'radius_solar' => [1.4, 2.4], 'mass_solar' => [1.4, 2.1], 'luminosity_solar' => [5, 25]],
            'F' => ['temperature_k' => [6000, 7500], 'radius_solar' => [1.15, 1.5], 'mass_solar' => [1.04, 1.4], 'luminosity_solar' => [1.5, 5]],
            'G' => ['temperature_k' => [5200, 6000], 'radius_solar' => [0.85, 1.15], 'mass_solar' => [0.8, 1.04], 'luminosity_solar' => [0.6, 1.5]],
            'K' => ['temperature_k' => [3700, 5200], 'radius_solar' => [0.6, 0.9], 'mass_solar' => [0.45, 0.8], 'luminosity_solar' => [0.08, 0.6]],
            'M' => ['temperature_k' => [2400, 3700], 'radius_solar' => [0.1, 0.6], 'mass_solar' => [0.08, 0.45], 'luminosity_solar' => [0.001, 0.08]],
        ][$spectral] ?? ['temperature_k' => [5200, 6000], 'radius_solar' => [0.85, 1.15], 'mass_solar' => [0.8, 1.04], 'luminosity_solar' => [0.6, 1.5]];

        $star = [
            'id' => $system['star']['id'],
            'name' => $system['star']['name'],
            'spectral_class' => $spectral,
            'temperature_k' => $this->value($systemSeed, 'star-temperature', ...$starData['temperature_k']),
            'radius_solar' => round($this->value($systemSeed, 'star-radius', 0, 1000) / 1000 * ($starData['radius_solar'][1] - $starData['radius_solar'][0]) + $starData['radius_solar'][0], 3),
            'mass_solar' => round(($starData['mass_solar'][0] + $starData['mass_solar'][1]) / 2, 3),
            'luminosity_solar' => round(($starData['luminosity_solar'][0] + $starData['luminosity_solar'][1]) / 2, 4),
            'color_hex' => ['O' => '#9bbcff', 'B' => '#b8ceff', 'A' => '#e1e9ff', 'F' => '#fff2dc', 'G' => '#fff0bd', 'K' => '#ffd0a1', 'M' => '#ff9a78'][$spectral] ?? '#fff0bd',
            'role' => 'primary',
        ];

        $companions = [];
        if ($system['classification'] === 'binary') {
            $companionClass = $this->pick($systemSeed, 'companion-spectral-class', ['G', 'K', 'M']);
            $companionRanges = [
                'G' => ['temperature_k' => [5200, 6000], 'radius_solar' => [0.85, 1.15], 'mass_solar' => [0.8, 1.04], 'luminosity_solar' => [0.6, 1.5]],
                'K' => ['temperature_k' => [3700, 5200], 'radius_solar' => [0.6, 0.9], 'mass_solar' => [0.45, 0.8], 'luminosity_solar' => [0.08, 0.6]],
                'M' => ['temperature_k' => [2400, 3700], 'radius_solar' => [0.1, 0.6], 'mass_solar' => [0.08, 0.45], 'luminosity_solar' => [0.001, 0.08]],
            ][$companionClass];
            $companions[] = [
                'id' => 'star_' . substr(hash('sha256', $system['id'] . ':companion:1'), 0, 16),
                'name' => 'Secondary ' . $companionClass . '-' . strtoupper(substr(hash('sha256', $systemSeed . ':companion-name'), 0, 2)),
                'spectral_class' => $companionClass,
                'temperature_k' => $this->value($systemSeed, 'companion-temperature', ...$companionRanges['temperature_k']),
                'radius_solar' => round(($companionRanges['radius_solar'][0] + $companionRanges['radius_solar'][1]) / 2, 3),
                'mass_solar' => round(($companionRanges['mass_solar'][0] + $companionRanges['mass_solar'][1]) / 2, 3),
                'luminosity_solar' => round(($companionRanges['luminosity_solar'][0] + $companionRanges['luminosity_solar'][1]) / 2, 4),
                'color_hex' => ['G' => '#fff0bd', 'K' => '#ffd0a1', 'M' => '#ff9a78'][$companionClass],
                'role' => 'secondary',
                'orbit_visual_radius' => 5.8,
                'orbital_period_days' => 24.0 + $this->value($systemSeed, 'binary-period', 0, 160),
            ];
        }

        $bodies = [];
        $orbitCount = $this->value($systemSeed, 'planet-count', 4, 8);
        $orbit = 0.28;
        for ($i = 0; $i < $orbitCount; $i++) {
            $bodySeed = $systemSeed . ':body:' . $i;
            $orbit *= $this->value($bodySeed, 'orbit-step', 145, 205) / 100;
            $kindRoll = $this->value($bodySeed, 'body-kind', 0, 99);
            $kind = $kindRoll < 24 ? 'gas_giant' : ($kindRoll < 34 ? 'ice_giant' : 'terrestrial');
            $radius = match ($kind) {
                'gas_giant' => $this->value($bodySeed, 'radius', 35000, 75000),
                'ice_giant' => $this->value($bodySeed, 'radius', 18000, 30000),
                default => $this->value($bodySeed, 'radius', 2500, 8500),
            };
            $body = [
                'id' => 'body_' . substr(hash('sha256', $bodySeed), 0, 16),
                'name' => 'World ' . ($i + 1),
                'type' => $kind,
                'orbit_au' => round($orbit, 4),
                'orbital_period_days' => round(sqrt(($orbit ** 3) / max(0.08, $star['mass_solar'])) * 365.256, 2),
                'eccentricity' => round($this->value($bodySeed, 'eccentricity', 0, 18) / 100, 2),
                'inclination_deg' => round($this->value($bodySeed, 'inclination', 0, 80) / 10, 1),
                'radius_km' => $radius,
                'visual_radius' => match ($kind) { 'gas_giant' => 0.46, 'ice_giant' => 0.31, default => 0.12 + ($radius / 85000) },
                'color_hex' => $this->pick($bodySeed, 'color', $kind === 'gas_giant' ? ['#c9a77c', '#d8c2a0', '#ad9274', '#b7a58c'] : ($kind === 'ice_giant' ? ['#7db8c9', '#8aaed0', '#75a8b5'] : ['#829b75', '#a88b70', '#8b8f9b', '#b9a27d', '#6f8e9e'])),
                'moons' => [],
            ];
            $moonCount = $kind === 'terrestrial' ? $this->value($bodySeed, 'moon-count', 0, 2) : $this->value($bodySeed, 'moon-count', 2, 6);
            for ($m = 0; $m < $moonCount; $m++) {
                $moonSeed = $bodySeed . ':moon:' . $m;
                $body['moons'][] = [
                    'id' => 'moon_' . substr(hash('sha256', $moonSeed), 0, 14),
                    'name' => 'Moon ' . ($i + 1) . '.' . ($m + 1),
                    'radius_km' => $this->value($moonSeed, 'radius', 250, 2400),
                    'orbit_visual' => 0.68 + $m * 0.24,
                    'visual_radius' => 0.025 + $this->value($moonSeed, 'visual-radius', 0, 30) / 1000,
                    'color_hex' => '#b9c0c1',
                ];
            }
            $bodies[] = $body;
        }

        $features = [];
        if ($this->value($systemSeed, 'belt-presence', 0, 99) < 48) {
            $features[] = [
                'id' => 'belt_' . substr(hash('sha256', $systemSeed . ':belt'), 0, 14),
                'name' => 'Planetoid Belt',
                'type' => 'planetoid_belt',
                'orbit_au' => round($orbit * 0.72, 4),
                'inner_au' => round($orbit * 0.68, 4),
                'outer_au' => round($orbit * 0.76, 4),
            ];
        }

        return [
            'schema_version' => 1,
            'generator' => self::GENERATOR_VERSION,
            'rules_profile' => 'CORE natural-system prototype; Traveller procedures not yet applied',
            'universe' => ['id' => $universe['id'], 'seed' => $seed, 'generator_version' => $universe['generator_version']],
            'constellation' => ['id' => $system['constellation_id'], 'name' => $system['constellation_id']],
            'system' => ['id' => $system['id'], 'seed' => $systemSeed, 'name' => $system['name'], 'classification' => $system['classification']],
            'star' => $star,
            'companions' => $companions,
            'bodies' => $bodies,
            'features' => $features,
            'generation_notes' => [
                'Deterministic preview data derived from the selected seed.',
                'Orbital periods use a simplified Keplerian estimate; eccentricity and inclination are metadata only in this prototype.',
                'Visual distances and radii are compressed for readability and are not to scale.',
                'Mongoose Traveller 2e integration remains a separate rules-audited implementation task.',
            ],
        ];
    }
}
