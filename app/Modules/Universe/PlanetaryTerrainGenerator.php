<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

/**
 * Creates the persistent, editable procedural terrain definition for one world.
 * The JSON stores generator inputs and authored features, not a baked heightmap.
 */
final class PlanetaryTerrainGenerator
{
    public const GENERATOR_VERSION = 4;

    public function generate(array $world, array $geography): array
    {
        $worldId = trim((string)($world['id'] ?? ''));
        $worldSeed = trim((string)($world['seed'] ?? ''));
        if ($worldId === '' || $worldSeed === '') {
            throw new \InvalidArgumentException('World ID and world seed are required for terrain generation.');
        }
        $radius = PlanetaryGeographyGenerator::physicalRadiusKm($world, $geography);
        if (!is_finite($radius) || $radius <= 0) {
            throw new \InvalidArgumentException('A valid planetary radius is required for terrain generation.');
        }
        $environment = WorldEnvironmentProfile::fromWorld($world);
        $surfaceHydrographics = (float)$environment['surface_hydrographics_fraction'];
        $seed = hash('sha256', "CORE-PLANETARY-TERRAIN-V1\n" . $worldSeed . "\n" . $worldId);
        // Starter land is authored in PlanetaryGeographyGenerator's canonical
        // hex map. Do not emit a renderer-only spawn_land override here.
        $spawnLand = null;

        return [
            'schema_version' => 1,
            'world' => [
                'id' => $worldId,
                'seed' => $worldSeed,
                'terrain_seed' => $seed,
                'radius_km' => $radius,
            ],
            'generator' => [
                'name' => 'CORE Spherical Fractal Terrain',
                'version' => self::GENERATOR_VERSION,
                'model' => 'spherical_domain_warped_fractal_noise',
                'parameters' => [
                    'algorithm' => 'core_spherical_tectonic_biome_v4',
                    'frequency_unit' => 'cycles_per_planet_circumference',
                    'hydrographics_fraction' => $surfaceHydrographics,
                    'surface_water_allowed' => (bool)$environment['surface_water_allowed'],
                    'atmosphere_code' => (int)$environment['atmosphere_code'],
                    'elevation_scale_km' => max(0.8, min(48.0, $radius * 0.0075)),
                    'relief_exaggeration' => 2.5,
                    'ocean_depth_scale_km' => max(0.25, min(18.0, $radius * 0.0028)),
                    'continental_frequency' => 3.2,
                    'regional_frequency' => 13.0,
                    'mountain_frequency' => (int)$environment['atmosphere_code'] >= 10 ? 16.0 : 21.0,
                    'detail_frequency' => 64.0,
                    'domain_warp_strength' => 0.34,
                    'tectonic_frequency' => 5.4,
                    'erosion_frequency' => 38.0,
                    'coastal_shelf_fraction' => 0.16,
                    'biome_model' => 'latitude_moisture_elevation_v1',
                    'temperature_lapse_rate_c_per_km' => 6.5,
                    'equator_to_pole_temperature_drop_c' => 28.0,
                    'mountain_threshold' => (int)$environment['atmosphere_code'] >= 10 ? 0.56 : 0.62,
                    'hill_threshold' => (int)$environment['atmosphere_code'] >= 10 ? 0.10 : 0.14,
                    'spawn_land' => $spawnLand,
                    'starting_region' => $surfaceHydrographics > 0.0 && $surfaceHydrographics < 1.0
                        ? [
                            'model' => 'balanced_land_ocean_v1',
                            'target_land_fraction' => 0.5,
                            'radius_km' => 6.5,
                            'transition_radius_km' => 24.0,
                        ]
                        : null,
                ],
            ],
            'modifications' => [],
            'feature_schema' => [
                'supported_types' => ['mountain', 'volcano', 'meteor_crater', 'elevation_stamp'],
                'coordinates' => 'latitude_longitude_degrees',
                'distance_unit' => 'kilometers',
                'height_unit' => 'kilometers',
                'fields' => [
                    'id' => 'stable developer-assigned identifier',
                    'type' => 'one of supported_types',
                    'latitude' => 'center latitude from -90 to 90',
                    'longitude' => 'center longitude from -180 to 180',
                    'radius_km' => 'feature influence radius',
                    'height_km' => 'positive relief or crater rim height',
                    'depth_km' => 'optional crater depression depth',
                ],
            ],
        ];
    }
}
