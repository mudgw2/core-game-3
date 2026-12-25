<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

use InvalidArgumentException;

/**
 * Deterministic natural-system model. Traveller rules remain a separate,
 * auditable profile; this layer supplies approximate physical detail.
 */
final class CelestialSystemGenerator
{
    public const GENERATOR_VERSION = 'CORE-NATURAL-SYSTEM-0.2.0';

    private function value(string $seed, string $key, int $min, int $max): int
    {
        return $min + (hexdec(substr(hash('sha256', $seed . "\n" . $key), 0, 8)) % ($max - $min + 1));
    }

    private function pick(string $seed, string $key, array $values): mixed
    {
        return $values[$this->value($seed, $key, 0, count($values) - 1)];
    }

    private function stellarProfile(string $seed, string $spectral): array
    {
        // Approximate main-sequence anchor points: temperature, mass, radius,
        // luminosity, nominal lifetime and display color.
        $anchors = [
            'O' => [40000, 16.0, 8.0, 50000, 0.0005, '#9bbcff'],
            'B' => [20000, 7.0, 4.0, 1000, 0.01, '#b8ceff'],
            'A' => [8500, 2.0, 1.8, 20, 1.2, '#e1e9ff'],
            'F' => [6700, 1.3, 1.3, 3.0, 3.5, '#fff2dc'],
            'G' => [5700, 1.0, 1.0, 1.0, 10.0, '#fff0bd'],
            'K' => [4500, 0.7, 0.75, 0.2, 25.0, '#ffd0a1'],
            'M' => [3200, 0.25, 0.35, 0.01, 150.0, '#ff9a78'],
        ];
        [$temp, $mass, $radius, $luminosity, $nominalLife, $color] = $anchors[$spectral] ?? $anchors['G'];
        $subclass = $this->value($seed, 'star-subclass', 0, 9);
        $factor = ($subclass - 4.5) / 9;
        $temperature = (int)round($temp * (1 - $factor * 0.17));
        $mass = max(0.08, $mass * (1 - $factor * 0.22));
        $radius = max(0.1, $radius * (1 - $factor * 0.18));
        $luminosity = max(0.0001, $luminosity * pow(10, -$factor * 0.55));
        $lifetime = max(0.003, 10.0 * $mass / $luminosity);

        return [
            'spectral_class' => $spectral,
            'spectral_subclass' => $subclass,
            'stellar_classification' => $spectral . $subclass . ' V',
            'luminosity_class' => 'V',
            'evolutionary_stage' => 'main_sequence',
            'temperature_k' => $temperature,
            'mass_solar' => round($mass, 4),
            'radius_solar' => round($radius, 4),
            'luminosity_solar' => round($luminosity, 5),
            'color_hex' => $color,
            'estimated_main_sequence_lifetime_gyr' => round($lifetime, 3),
            'age_gyr' => round($lifetime * ($this->value($seed, 'star-age', 5, 75) / 100), 3),
            'nominal_anchor_lifetime_gyr' => $nominalLife,
        ];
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
        $star = array_merge([
            'id' => $system['star']['id'],
            'name' => $system['star']['name'],
            'role' => 'primary',
        ], $this->stellarProfile($systemSeed, $spectral));

        $companions = [];
        if ($system['classification'] === 'binary') {
            $companionClass = $this->pick($systemSeed, 'companion-spectral-class', ['G', 'K', 'M']);
            $companions[] = array_merge([
                'id' => 'star_' . substr(hash('sha256', $system['id'] . ':companion:1'), 0, 16),
                'name' => 'Secondary ' . $companionClass . '-' . strtoupper(substr(hash('sha256', $systemSeed . ':companion-name'), 0, 2)),
                'role' => 'secondary',
                'orbit_visual_radius' => 5.8,
                'orbital_period_days' => 24.0 + $this->value($systemSeed, 'binary-period', 0, 160),
            ], $this->stellarProfile($systemSeed . ':companion', $companionClass));
        }

        $frostLineAu = round(2.7 * sqrt(max(0.001, $star['luminosity_solar'])), 4);
        $count = $this->value($systemSeed, 'planet-count', 4, 8);
        $bodies = [];
        $previousOrbit = 0.0;

        for ($i = 0; $i < $count; $i++) {
            $bodySeed = $systemSeed . ':body:' . $i;
            $orbit = $i === 0
                ? 0.35 + $this->value($bodySeed, 'inner-orbit', 0, 45) / 100
                : $previousOrbit * (1.55 + $this->value($bodySeed, 'orbital-spacing', 0, 55) / 100);
            $orbit = max($orbit, $previousOrbit + 0.12);
            $previousOrbit = $orbit;

            $beyondFrost = $orbit >= $frostLineAu;
            $formationRoll = $this->value($bodySeed, 'formation-type', 0, 99);
            if ($beyondFrost && $formationRoll < 43) {
                $kind = 'gas_giant';
            } elseif ($beyondFrost && $formationRoll < 75) {
                $kind = 'ice_giant';
            } else {
                $kind = 'terrestrial';
            }

            $radius = match ($kind) {
                'gas_giant' => $this->value($bodySeed, 'radius', 35000, 75000),
                'ice_giant' => $this->value($bodySeed, 'radius', 18000, 30000),
                default => $this->value($bodySeed, 'radius', 2500, 8500),
            };
            $eccentricity = $this->value($bodySeed, 'eccentricity', 0, 12) / 100;
            $inclination = $this->value($bodySeed, 'inclination', 0, 35) / 10;
            $periodYears = sqrt(pow($orbit, 3) / max(0.0001, $star['mass_solar']));
            $equilibrium = 278.5 * pow(max(0.0001, $star['luminosity_solar']), 0.25) / sqrt($orbit);
            $planetMassEarth = match ($kind) {
                'gas_giant' => 40 + $this->value($bodySeed, 'mass-earth', 0, 260),
                'ice_giant' => 10 + $this->value($bodySeed, 'mass-earth', 0, 15),
                default => min(20, pow($radius / 6371, 2.7)),
            };
            $hillAu = $orbit * (1 - $eccentricity) * pow(($planetMassEarth * 3.003e-6) / (3 * max(0.0001, $star['mass_solar'])), 1 / 3);
            $moonCount = $kind === 'terrestrial'
                ? $this->value($bodySeed, 'moon-count', 0, 2)
                : $this->value($bodySeed, 'moon-count', 2, 6);
            $moons = [];

            for ($m = 0; $m < $moonCount; $m++) {
                $moonSeed = $bodySeed . ':moon:' . $m;
                $moons[] = [
                    'id' => 'moon_' . substr(hash('sha256', $moonSeed), 0, 14),
                    'name' => 'Moon ' . ($i + 1) . '.' . ($m + 1),
                    'radius_km' => $this->value($moonSeed, 'radius', 250, 2400),
                    'orbit_hill_fraction' => round(0.08 + $m * 0.055, 3),
                    'orbit_visual' => 0.68 + $m * 0.24,
                    'visual_radius' => 0.025 + $this->value($moonSeed, 'visual-radius', 0, 30) / 1000,
                    'color_hex' => '#b9c0c1',
                ];
            }

            $bodies[] = [
                'id' => 'body_' . substr(hash('sha256', $bodySeed), 0, 16),
                'name' => 'World ' . ($i + 1),
                'type' => $kind,
                'formation_region' => $beyondFrost ? 'beyond_frost_line' : 'inside_frost_line',
                'orbit_au' => round($orbit, 4),
                'orbital_period_days' => round($periodYears * 365.256, 2),
                'eccentricity' => round($eccentricity, 2),
                'inclination_deg' => round($inclination, 1),
                'radius_km' => $radius,
                'hill_sphere_radius_au' => round($hillAu, 6),
                'equilibrium_temperature_k' => (int)round($equilibrium),
                'visual_radius' => match ($kind) {
                    'gas_giant' => 0.46,
                    'ice_giant' => 0.31,
                    default => 0.12 + ($radius / 85000),
                },
                'color_hex' => $this->pick(
                    $bodySeed,
                    'color',
                    $kind === 'gas_giant'
                        ? ['#c9a77c', '#d8c2a0', '#ad9274', '#b7a58c']
                        : ($kind === 'ice_giant'
                            ? ['#7db8c9', '#8aaed0', '#75a8b5']
                            : ['#829b75', '#a88b70', '#8b8f9b', '#b9a27d', '#6f8e9e'])
                ),
                'moons' => $moons,
            ];
        }

        $features = [];
        if ($this->value($systemSeed, 'belt-presence', 0, 99) < 48) {
            $beltCenter = $frostLineAu > 0.5 ? $frostLineAu : max(1.2, $previousOrbit * 0.72);
            $features[] = [
                'id' => 'belt_' . substr(hash('sha256', $systemSeed . ':belt'), 0, 14),
                'name' => 'Planetoid Belt',
                'type' => 'planetoid_belt',
                'orbit_au' => round($beltCenter, 4),
                'inner_au' => round($beltCenter * 0.94, 4),
                'outer_au' => round($beltCenter * 1.06, 4),
            ];
        }

        return [
            'schema_version' => 1,
            'generator' => self::GENERATOR_VERSION,
            'rules_profile' => 'CORE natural-system model; Mongoose Traveller 2e procedures not yet applied',
            'universe' => ['id' => $universe['id'], 'seed' => $seed, 'generator_version' => $universe['generator_version']],
            'constellation' => ['id' => $system['constellation_id'], 'name' => $system['constellation_id']],
            'system' => ['id' => $system['id'], 'seed' => $systemSeed, 'name' => $system['name'], 'classification' => $system['classification']],
            'star' => $star,
            'companions' => $companions,
            'architecture' => [
                'model' => 'single-star protoplanetary-disk approximation',
                'frost_line_au' => $frostLineAu,
                'binary_stability' => $companions
                    ? 'visual companion only; S-type/P-type stability zones not yet modelled'
                    : 'single-star',
            ],
            'bodies' => $bodies,
            'features' => $features,
            'generation_notes' => [
                'Stellar classification is a main-sequence spectral subtype and luminosity class V, with approximate anchor-based properties.',
                'Planet formation is biased by the frost line; this is a simplified disk model, not an N-body formation simulation.',
                'Orbital periods use Kepler third law; eccentricity and inclination are applied in the visualization.',
                'Moon orbital distances are constrained as fractions of the parent Hill sphere.',
                'Visual distances and radii are compressed for readability and are not to scale.',
                'Binary stability, resonances, migration and N-body interactions remain future work.',
                'Mongoose Traveller 2e generation procedures remain a separate rules-audited layer.',
            ],
        ];
    }
}
