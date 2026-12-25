<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

/** Independent climate baseline; elevation is an input to later climate simulation, not its generator. */
final class PlanetaryClimateGenerator
{
    public function generate(array $world, array $geography): array
    {
        $worldId = trim((string)($world['id'] ?? ''));
        $seed = trim((string)($world['seed'] ?? ''));
        if ($worldId === '' || $seed === '') throw new \InvalidArgumentException('World ID and world seed are required for climate generation.');
        $hash = hash('sha256', "CORE-PLANETARY-CLIMATE-V1\n" . $seed . "\n" . $worldId);
        $radius = PlanetaryGeographyGenerator::physicalRadiusKm($world, $geography);
        $size = (int)($world['size'] ?? 0);
        $environment = WorldEnvironmentProfile::fromWorld($world);
        $climateSeed = (string)($world['seed'] ?? $worldId);
        $cloudHash = hash('sha256', "CORE-CLOUD-CLIMATE-V1\\n" . $climateSeed . "\\n" . $worldId);
        $hydrographics = (float)$environment['surface_hydrographics_fraction'];
        $atmosphereCode = (int)$environment['atmosphere_code'];
        $meanTemperature = -12 + (hexdec(substr($hash, 0, 4)) / 65535) * 42;
        $cloudCoverage = $atmosphereCode < 2 ? 0.0 : min(0.96, max(0.0,
            $hydrographics * 0.68
            + (hexdec(substr($cloudHash, 0, 4)) / 65535) * 0.24
            + ($meanTemperature > 18 ? 0.08 : 0.0)
        ));
        $windDirection = (hexdec(substr($cloudHash, 4, 4)) / 65535) * 360.0;
        $windSpeed = $atmosphereCode < 2 ? 0.0 : round(4 + (hexdec(substr($cloudHash, 8, 4)) / 65535) * 56, 1);
        $cloudModel = [
            'model' => 'seeded_procedural_cloud_field_v1',
            'source' => 'world_seed_climate_estimate',
            'is_simulated_weather' => false,
            'coverage_fraction' => round($cloudCoverage, 3),
            'optical_depth' => round($cloudCoverage * (0.45 + (hexdec(substr($cloudHash, 12, 2)) / 255) * 0.9), 3),
            'base_altitude_km' => round(1.2 + (hexdec(substr($cloudHash, 14, 2)) / 255) * 5.8, 2),
            'wind_direction_degrees' => round($windDirection, 1),
            'wind_speed_kmh' => $windSpeed,
            'cloud_type' => $meanTemperature < -8 ? 'ice_crystal' : ($meanTemperature > 24 ? 'convective' : 'mixed_water_ice'),
            'seed' => substr($cloudHash, 0, 16),
        ];
        return [
            'schema_version' => 1,
            'world' => ['id' => $worldId, 'seed' => $seed],
            'generator' => ['name' => 'CORE Planetary Climate Baseline', 'version' => 1],
            'parameters' => [
                'mean_surface_temperature_c' => round(-12 + (hexdec(substr($hash, 0, 4)) / 65535) * 42, 2),
                'equator_to_pole_temperature_drop_c' => 28.0,
                'elevation_lapse_rate_c_per_km' => 6.5,
                'axial_tilt_degrees' => (float)($world['physical']['axial_tilt_degrees'] ?? 0),
                'moisture_seed' => substr($hash, 8, 24),
                'hydrographics_fraction' => (float)$environment['surface_hydrographics_fraction'],
                'atmosphere_profile' => (string)$environment['atmosphere_code'],
                'atmosphere_code' => (int)$environment['atmosphere_code'],
                'atmosphere_model' => $environment['atmosphere_model'],
                'cloud_model' => $cloudModel,
                'surface_water_allowed' => (bool)$environment['surface_water_allowed'],
                'ordinary_vegetation_allowed' => (bool)$environment['ordinary_vegetation_allowed'],
                'world_radius_km' => $radius,
                'world_size_code' => $size,
            ],
            'layers' => ['temperature', 'moisture', 'atmospheric_effects'],
        ];
    }
}
