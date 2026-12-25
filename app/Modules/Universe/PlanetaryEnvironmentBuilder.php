<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

/**
 * Builds the single versioned data contract consumed by the planetary
 * environment renderer. Generation remains deterministic and server-owned.
 */
final class PlanetaryEnvironmentBuilder
{
    public const CONTRACT_VERSION = 1;

    private const CLIMATE_PRESETS = [
        'temperate' => 12.0,
        'arid' => 26.0,
        'tropical' => 29.0,
        'frozen' => -32.0,
    ];

    public function build(array $world, array $stellarContext = [], string $climateProfile = ''): array
    {
        $worldId = trim((string)($world['id'] ?? ''));
        $worldSeed = trim((string)($world['seed'] ?? ''));
        $uwp = strtoupper(trim((string)($world['uwp'] ?? '')));
        if ($worldId === '' || $worldSeed === '' || !preg_match('/^[A-EX][0-9A-F]{7}$/', $uwp)) {
            throw new \InvalidArgumentException('A canonical world ID, seed, and valid UWP are required for environment generation.');
        }

        $climateProfile = strtolower(trim($climateProfile));
        if ($climateProfile !== '' && !array_key_exists($climateProfile, self::CLIMATE_PRESETS)) {
            throw new \InvalidArgumentException('Climate test profile must be temperate, arid, tropical or frozen.');
        }

        // Resolve the shared UWP policy once at the orchestration boundary.
        $environment = WorldEnvironmentProfile::fromWorld($world);
        $geography = (new PlanetaryGeographyGenerator())->generate($world);
        $climate = (new PlanetaryClimateGenerator())->generate($world, $geography, $stellarContext);

        if ($climateProfile !== '') {
            $climate['parameters']['mean_surface_temperature_c'] = self::CLIMATE_PRESETS[$climateProfile];
            $climate['parameters']['test_profile'] = $climateProfile;
            $climate['parameters']['test_override'] = true;
        }

        // The renderer receives climate as a sibling of terrain. Keeping both
        // outputs inside this builder lets the contract validate their shared
        // world identity and UWP inputs before either reaches the browser.
        $terrain = (new PlanetaryTerrainGenerator())->generate($world, $geography);

        $sections = [
            'geography' => $geography,
            'terrain' => $terrain,
            'climate' => $climate,
        ];
        foreach ($sections as $name => $section) {
            $sectionWorld = $section['world'] ?? [];
            if (($sectionWorld['id'] ?? null) !== $worldId || ($sectionWorld['seed'] ?? null) !== $worldSeed) {
                throw new \UnexpectedValueException('Environment contract identity mismatch in ' . $name . ' section.');
            }
        }
        if (($environment['uwp'] ?? null) !== $uwp
            || ($geography['world']['uwp'] ?? null) !== $uwp
            || (int)($environment['atmosphere_code'] ?? -1) !== hexdec($uwp[2])
            || (int)($environment['hydrographics_code'] ?? -1) !== hexdec($uwp[3])
            || (int)($terrain['generator']['parameters']['atmosphere_code'] ?? -1) !== hexdec($uwp[2])
            || abs((float)($terrain['generator']['parameters']['hydrographics_fraction'] ?? -1) - (float)$environment['surface_hydrographics_fraction']) > 0.000001
        ) {
            throw new \UnexpectedValueException('Environment contract contains conflicting UWP-derived values.');
        }

        $identity = [
            'world_id' => $worldId,
            'world_seed' => $worldSeed,
            'uwp' => $uwp,
            'geography_fingerprint' => (string)($geography['generation_fingerprint'] ?? ''),
            'terrain_seed' => (string)($terrain['world']['terrain_seed'] ?? ''),
            'climate_model' => (string)($climate['generator']['name'] ?? ''),
            'climate_profile' => $climateProfile,
        ];
        $fingerprint = hash('sha256', json_encode($identity, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));

        return [
            'version' => self::CONTRACT_VERSION,
            'fingerprint' => $fingerprint,
            'identity' => $identity,
            'environment' => $environment,
            'geography' => $geography,
            'terrain' => $terrain,
            'climate' => $climate,
        ];
    }
}
