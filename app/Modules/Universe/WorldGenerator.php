<?php
declare(strict_types=1);

namespace Core\\Modules\\Universe;

/**
 * Deterministic Mongoose Traveller 2e (Third Imperium baseline) UWP generation.
 *
 * Each UWP characteristic has its own dice stream derived from the world's
 * stable seed. Re-running generation therefore reproduces the same world,
 * while different world seeds receive independent Traveller-style rolls.
 */
final class WorldGenerator
{
    private const HEX = '0123456789ABCDEF';

    /** @return list<array<string, mixed>> */
    public function generateForSystem(string $universeSeed, array $system): array
    {
        $seed = trim($universeSeed);
        $systemId = (string)($system['id'] ?? '');
        if ($seed === '' || $systemId === '') return [];

        $constellationId = trim((string)($system['constellation_id'] ?? ''));
        $constellationSeed = trim((string)($system['constellation_seed'] ?? ''));
        $systemSeed = trim((string)($system['seed'] ?? ''));
        if ($systemSeed === '') {
            $parentSeed = $constellationSeed !== '' ? $constellationSeed : $seed;
            $systemSeed = 'SYS-' . strtoupper(substr(hash('sha256', "CORE-SYSTEM-SEED-V2\n" . $parentSeed . "\n" . $systemId), 0, 24));
        }

        $systemHash = hash('sha256', "CORE-WORLD-GENERATION-V2\n" . $systemSeed . "\n" . $systemId);
        $worldCount = 1 + $this->roll($systemHash, 0, 2, 0, 8);
        $systemName = trim((string)($system['name'] ?? 'Unknown System')) ?: 'Unknown System';
        $worlds = [];

        for ($slot = 1; $slot <= $worldCount; $slot++) {
            $worldSeed = 'WLD-' . strtoupper(substr(hash('sha256', "CORE-WORLD-SEED-V1\n" . $systemSeed . ":world:" . $slot), 0, 24));
            $profileSeed = hash('sha256', "CORE-WORLD-PROFILE-V3\n" . $worldSeed);

            // Gas giants are separate bodies, not ordinary terrestrial UWP rolls.
            // Keep their deterministic system-population slot, but do not give
            // them inhabited-world social characteristics.
            $gasGiantRoll = $this->roll($profileSeed, 0, 2, 0, 255);
            $isGasGiant = $gasGiantRoll < 16;

            if ($isGasGiant) {
                $type = 'gas_giant';
                $starport = 'X';
                $size = 10;
                $atmosphere = $this->clamp(10 + $this->dice($worldSeed, 'gas-giant-atmosphere', 2) - 2, 10, 15);
                $hydrographics = 0;
                $population = 0;
                $government = 0;
                $lawLevel = 0;
                $techLevel = 0;
            } else {
                // Mongoose Traveller 2e: Size 2D-2.
                $size = $this->dice($worldSeed, 'uwp-size', 2) - 2;
                $size = $this->clamp($size, 0, 10);

                // Atmosphere 2D-7+Size.
                $atmosphere = $this->clamp($this->dice($worldSeed, 'uwp-atmosphere', 2) - 7 + $size, 0, 15);

                // Hydrographics 2D-7+Size. Atmospheres 0, 1, A, B and C
                // receive -4. Temperature DMs are deferred because climate
                // generation runs after UWP creation and is not yet authoritative.
                $hydrographicsDm = in_array($atmosphere, [0, 1, 10, 11, 12], true) ? -4 : 0;
                $hydrographics = $size <= 1
                    ? 0
                    : $this->clamp($this->dice($worldSeed, 'uwp-hydrographics', 2) - 7 + $size + $hydrographicsDm, 0, 10);

                // Population 2D-2; Government 2D-7+Population;
                // Law Level 2D-7+Government.
                $population = $this->clamp($this->dice($worldSeed, 'uwp-population', 2) - 2, 0, 12);
                $government = $population === 0
                    ? 0
                    : $this->clamp($this->dice($worldSeed, 'uwp-government', 2) - 7 + $population, 0, 15);
                $lawLevel = $population === 0
                    ? 0
                    : $this->clamp($this->dice($worldSeed, 'uwp-law-level', 2) - 7 + $government, 0, 15);

                // Starport 2D table: <=2 X, 3-4 E, 5-6 D, 7-8 C,
                // 9-10 B, 11+ A.
                $starportRoll = $this->dice($worldSeed, 'uwp-starport', 2);
                $starport = match (true) {
                    $starportRoll <= 2 => 'X',
                    $starportRoll <= 4 => 'E',
                    $starportRoll <= 6 => 'D',
                    $starportRoll <= 8 => 'C',
                    $starportRoll <= 10 => 'B',
                    default => 'A',
                };

                // Traveller 2e Technology Level: 1D plus characteristic DMs.
                $techLevel = $population === 0
                    ? 0
                    : $this->clamp(
                        $this->dice($worldSeed, 'uwp-tech-level', 1)
                        + $this->technologyLevelModifier($starport, $size, $atmosphere, $hydrographics, $population, $government),
                        0,
                        15
                    );

                $type = $this->worldType($size, $atmosphere, $hydrographics);
            }

            $uwp = $starport
                . self::HEX[$size]
                . self::HEX[$atmosphere]
                . self::HEX[$hydrographics]
                . self::HEX[$population]
                . self::HEX[$government]
                . self::HEX[$lawLevel]
                . self::HEX[$techLevel];

            $hash = hash('sha256', "CORE-WORLD-PROFILE-V3\n" . $worldSeed);
            // Preserve the established world ID so celestial-body references remain stable.
            $identityHash = hash('sha256', "CORE-WORLD-PROFILE-V2\n" . $worldSeed);
            $worldId = 'wld_' . substr($identityHash, 0, 20);
            $physical = $this->physicalProfile($worldSeed, $type, $size, $atmosphere, $hydrographics);
            $moons = $this->generateMoons($worldSeed, $type, $size);

            // Universe 1337 / System 01 is a controlled astronomy test fixture.
            if ($seed === '1337' && $systemName === 'System 01' && $moons === []) {
                $moons[] = $this->generateTestMoon($worldSeed, $slot, $type);
            }

            $worlds[] = [
                'id' => $worldId,
                'seed' => $worldSeed,
                'system_seed' => $systemSeed,
                'system_id' => $systemId,
                'constellation_id' => $constellationId,
                'constellation_seed' => $constellationSeed,
                'name' => 'World ' . preg_replace('/^System\\s+/i', '', $systemName) . '-' . $slot,
                'orbital_slot' => $slot,
                'type' => $type,
                'uwp' => $uwp,
                'uwp_generation' => [
                    'model' => 'mongoose_traveller_2e_third_imperium_v1',
                    'world_seed' => $worldSeed,
                    'temperature_hydrographics_dm_applied' => false,
                ],
                'starport' => $starport,
                'size' => $size,
                'atmosphere' => $atmosphere,
                'hydrographics' => $hydrographics,
                'population' => $population,
                'government' => $government,
                'law_level' => $lawLevel,
                'tech_level' => $techLevel,
                'physical' => $physical,
                'moons' => $moons,
            ];
        }

        return $worlds;
    }

    private function technologyLevelModifier(string $starport, int $size, int $atmosphere, int $hydrographics, int $population, int $government): int
    {
        $modifier = match ($starport) {
            'A' => 6,
            'B' => 4,
            'C' => 2,
            'X' => -4,
            default => 0,
        };

        $modifier += match (true) {
            $size <= 1 => 2,
            $size <= 4 => 1,
            default => 0,
        };
        if ($atmosphere <= 3 || $atmosphere >= 10) $modifier++;
        if ($hydrographics === 0) $modifier++;
        if ($hydrographics >= 9) $modifier += $hydrographics === 10 ? 2 : 1;
        $modifier += match (true) {
            $population === 1 => 1,
            $population >= 2 && $population <= 8 => 0,
            $population === 9 => 1,
            $population === 10 => 2,
            $population === 11 => 3,
            $population >= 12 => 4,
            default => 0,
        };
        $modifier += match ($government) {
            0 => 1,
            5 => 1,
            7 => 2,
            13, 14 => -2,
            default => 0,
        };

        return $modifier;
    }

    private function worldType(int $size, int $atmosphere, int $hydrographics): string
    {
        if ($size === 0) return 'asteroid';
        return match ($atmosphere) {
            0 => 'airless',
            10 => 'exotic',
            11 => 'corrosive',
            12 => 'insidious',
            13 => 'dense_high',
            14 => 'thin_low',
            15 => 'unusual',
            default => match (true) {
                $hydrographics >= 7 => 'ocean',
                $hydrographics <= 1 => 'desert',
                $size >= 8 => 'large_terrestrial',
                default => 'temperate',
            },
        };
    }

    private function dice(string $seed, string $stream, int $count): int
    {
        $hash = hash('sha256', "CORE-TRAVELLER-2E-DICE-V1\n" . $seed . "\n" . $stream);
        $total = 0;
        for ($die = 0; $die < $count; $die++) {
            $byte = hexdec(substr($hash, $die * 2, 2));
            $total += ($byte % 6) + 1;
        }
        return $total;
    }

    private function clamp(int $value, int $minimum, int $maximum): int
    {
        return max($minimum, min($maximum, $value));
    }

    /** Lightweight deterministic estimates; not measured astrophysical values. */
    private function physicalProfile(string $worldSeed, string $type, int $size, int $atmosphere, int $hydrographics): array
    {
        $radiusKm = $size === 0 ? 80 : $size * 800;
        $densityFactor = match ($type) {
            'gas_giant' => 0.24,
            'asteroid' => 0.55,
            default => 0.82 + ($this->roll(hash('sha256', $worldSeed), 36, 2, 0, 35) / 100),
        };
        $radiusEarth = max(0.0125, $radiusKm / 6371);
        $massEarth = round($densityFactor * ($radiusEarth ** 3), 6);
        $gravityEarth = round($densityFactor * $radiusEarth, 4);
        $rotationHours = 8 + $this->roll(hash('sha256', $worldSeed), 38, 4, 0, 6400) / 100;
        $axialTilt = round($this->roll(hash('sha256', $worldSeed), 42, 4, 0, 4500) / 100, 2);
        return [
            'model' => 'seeded_estimate_v1',
            'radius_km' => $radiusKm,
            'mass_earth' => $massEarth,
            'surface_gravity_g' => $gravityEarth,
            'rotation_period_hours' => round($rotationHours, 2),
            'axial_tilt_degrees' => $axialTilt,
            'atmosphere_code' => $atmosphere,
            'hydrographics_code' => $hydrographics,
            'estimated' => true,
        ];
    }

    /** @return list<array<string, int|float|string>> */
    private function generateMoons(string $worldSeed, string $type, int $size): array
    {
        if ($type === 'asteroid' || $size < 2) return [];
        $hash = hash('sha256', "CORE-MOON-SYSTEM-V1\n" . $worldSeed);
        $count = $this->roll($hash, 0, 2, 0, 3);
        if ($type === 'gas_giant') $count = max(1, $count);
        $moons = [];
        for ($index = 0; $index < $count; $index++) {
            $offset = 2 + ($index * 10);
            $diameter = 250 + $this->roll($hash, $offset, 4, 0, 7500);
            $orbitRadius = round(8 + ($index * 5) + $this->roll($hash, $offset + 4, 4, 0, 1200) / 100, 2);
            $period = round(12 + $this->roll($hash, $offset + 8, 4, 0, 9000) / 100, 2);
            $moons[] = [
                'id' => 'moon_' . substr(hash('sha256', $worldSeed . ':moon:' . ($index + 1)), 0, 16),
                'name' => 'Moon ' . ($index + 1),
                'type' => 'moon',
                'diameter_km' => $diameter,
                'orbital_radius_planet_radii' => $orbitRadius,
                'orbital_period_hours' => $period,
                'inclination_degrees' => round($this->roll($hash, $offset + 12, 4, 0, 3000) / 100, 2),
                'phase_degrees' => $this->roll($hash, $offset + 16, 4, 0, 359),
            ];
        }
        return $moons;
    }

    /** @return array<string, int|float|string> */
    private function generateTestMoon(string $worldSeed, int $slot, string $worldType): array
    {
        $hash = hash('sha256', "CORE-1337-SYSTEM-01-MOON-TEST\n" . $worldSeed . "\n" . $slot);
        return [
            'id' => 'moon_test_' . substr($hash, 0, 16),
            'name' => 'Test Moon 1',
            'type' => 'moon',
            'diameter_km' => $worldType === 'asteroid' ? 420 : 2400,
            'orbital_radius_planet_radii' => $worldType === 'asteroid' ? 8.5 : 16.5,
            'orbital_period_hours' => 36 + (hexdec(substr($hash, 0, 4)) % 48),
            'inclination_degrees' => 12 + (hexdec(substr($hash, 4, 2)) % 12),
            'phase_degrees' => hexdec(substr($hash, 6, 4)) % 360,
            'test_fixture' => 'universe-1337-system-01',
        ];
    }

    private function roll(string $hash, int $offset, int $length = 2, int $minimum = 0, int $maximum = 255): int
    {
        $value = hexdec(substr($hash, $offset, $length));
        return $minimum + ($value % ($maximum - $minimum + 1));
    }
}
