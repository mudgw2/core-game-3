<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

/** Independent climate baseline; elevation is an input to later climate simulation, not its generator. */
final class PlanetaryClimateGenerator
{
    public function generate(array $world, array $geography, array $stellarContext = []): array
    {
        $worldId = trim((string)($world['id'] ?? ''));
        $seed = trim((string)($world['seed'] ?? ''));
        if ($worldId === '' || $seed === '') throw new \InvalidArgumentException('World ID and world seed are required for climate generation.');
        $hash = hash('sha256', "CORE-PLANETARY-CLIMATE-V1\n" . $seed . "\n" . $worldId);
        $radius = PlanetaryGeographyGenerator::physicalRadiusKm($world, $geography);
        $size = (int)($world['size'] ?? 0);
        $environment = WorldEnvironmentProfile::fromWorld($world);
        $climateSeed = (string)($world['seed'] ?? $worldId);
        $cloudHash = hash('sha256', "CORE-CLOUD-CLIMATE-V1\n" . $climateSeed . "\n" . $worldId);
        $hydrographics = (float)$environment['surface_hydrographics_fraction'];
        $atmosphereCode = (int)$environment['atmosphere_code'];
        $luminosity = (float)($stellarContext['star']['luminosity_solar'] ?? 0);
        $orbit = (float)($stellarContext['body']['orbit_au'] ?? 0);
        $eccentricity = min(0.95, max(0.0, (float)($stellarContext['body']['eccentricity'] ?? 0)));
        $flux = $luminosity > 0 && $orbit > 0 ? $luminosity / ($orbit * $orbit * sqrt(1 - $eccentricity * $eccentricity)) : null;
        $albedo = 0.30;
        $pressure = (float)($environment['atmosphere_model']['pressure_atm_estimate'] ?? 0);
        $greenhouse = min(45.0, 33.0 * sqrt(max(0.0, $pressure)));
        $meanTemperature = $flux === null
            ? -12 + (hexdec(substr($hash, 0, 4)) / 65535) * 42
            : 278.5 * pow($flux, 0.25) * pow(1 - $albedo, 0.25) - 273.15 + $greenhouse;
        $energy = [
            'model' => 'annual_mean_energy_balance_v1',
            'available' => $flux !== null,
            'luminosity_solar' => $luminosity ?: null,
            'semi_major_axis_au' => $orbit ?: null,
            'eccentricity' => $eccentricity,
            'mean_flux_earth' => $flux,
            'perihelion_flux_earth' => $flux === null ? null : $luminosity / pow($orbit * (1 - $eccentricity), 2),
            'aphelion_flux_earth' => $flux === null ? null : $luminosity / pow($orbit * (1 + $eccentricity), 2),
            'earth_flux_reference_orbit_au' => $flux === null ? null : round(sqrt($luminosity), 5),
            'albedo_assumed' => $albedo,
            'greenhouse_warming_c_estimate' => $greenhouse,
            'temperature_c_estimate' => round($meanTemperature, 2),
            'outside_temperate_range' => $flux === null ? null : ($meanTemperature < 0 || $meanTemperature > 40),
            'temperature_source' => $flux === null ? 'seeded_fallback' : 'energy_balance_estimate',
        ];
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
                'mean_surface_temperature_c' => round($meanTemperature, 2),
                'stellar_energy' => $energy,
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
