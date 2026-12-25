<?php
declare(strict_types=1);

namespace Core\Modules\Universe;

/**
 * One UWP-derived environmental policy shared by procedural world systems.
 * UWP positions: size [1], atmosphere [2], hydrographics [3].
 */
final class WorldEnvironmentProfile
{
    private const HEX = '0123456789ABCDEF';

    public static function fromWorld(array $world): array
    {
        $uwp = strtoupper(trim((string)($world['uwp'] ?? '')));
        $validUwp = strlen($uwp) >= 4
            && str_contains(self::HEX, $uwp[1])
            && str_contains(self::HEX, $uwp[2])
            && str_contains(self::HEX, $uwp[3]);

        $atmosphere = $validUwp
            ? (int)strpos(self::HEX, $uwp[2])
            : max(0, min(15, (int)($world['atmosphere'] ?? 0)));
        $hydrographics = $validUwp
            ? (int)strpos(self::HEX, $uwp[3])
            : max(0, min(10, (int)($world['hydrographics'] ?? 0)));
        $type = strtolower((string)($world['type'] ?? 'terrestrial'));
        $solid = !in_array($type, ['gas_giant', 'asteroid'], true);
        $hasAtmosphere = $atmosphere > 0;
        $surfaceWaterAllowed = $solid && $hasAtmosphere && $hydrographics > 0;

        // Ordinary surface vegetation requires a non-hostile, sufficiently
        // substantial atmosphere as well as UWP hydrographics. Exotic,
        // corrosive, insidious and vacuum atmospheres do not get generic trees.
        $vegetationAllowed = $solid
            && $atmosphere >= 4 && $atmosphere <= 9
            && $hydrographics > 0;

        // Traveller atmosphere codes describe broad environmental classes,
        // not measured gas mixtures. Pressure values are deliberately broad
        // rendering/simulation estimates; composition remains an explicit
        // profile family until a world has authored or generated chemistry.
        $atmosphereClasses = [
            0 => ['vacuum', 'none', 0.0, 'none'],
            1 => ['trace', 'trace_gases', 0.001, 'trace'],
            2 => ['very_thin_tainted', 'thin_tainted', 0.05, 'thin_tainted'],
            3 => ['very_thin', 'thin', 0.15, 'thin'],
            4 => ['thin_tainted', 'thin_tainted', 0.25, 'thin_tainted'],
            5 => ['thin', 'nitrogen_rich_possible', 0.5, 'thin'],
            6 => ['standard', 'temperate_mixed_gas', 1.0, 'standard'],
            7 => ['standard_tainted', 'tainted_mixed_gas', 1.0, 'standard_tainted'],
            8 => ['dense', 'dense_mixed_gas', 2.0, 'dense'],
            9 => ['dense_tainted', 'tainted_dense_gas', 2.0, 'dense_tainted'],
            10 => ['exotic', 'exotic_or_unbreathable', 1.0, 'exotic'],
            11 => ['corrosive', 'corrosive_gas', 1.0, 'corrosive'],
            12 => ['insidious', 'reactive_or_insidious_gas', 1.0, 'insidious'],
            13 => ['dense_high', 'dense_high_pressure_gas', 10.0, 'dense_high'],
            14 => ['thin_low', 'thin_low_pressure_gas', 0.1, 'thin_low'],
            15 => ['unusual', 'unclassified_gas_mixture', 1.0, 'unusual'],
        ];
        [$atmosphereClass, $compositionFamily, $pressureAtm, $renderClass] =
            $atmosphereClasses[$atmosphere] ?? $atmosphereClasses[15];
        $scatteringStrength = $pressureAtm <= 0
            ? 0.0
            : max(0.08, min(1.0, log(1.0 + $pressureAtm) / log(11.0)));
        if (in_array($atmosphere, [10, 11, 12, 15], true)) {
            $scatteringStrength *= 0.72;
        }

        $atmosphereModel = [
            'model' => 'traveller_uwp_atmosphere_estimate_v1',
            'code' => $atmosphere,
            'classification' => $atmosphereClass,
            'pressure_atm_estimate' => $pressureAtm,
            'pressure_is_estimated' => true,
            'composition_family' => $compositionFamily,
            'composition_is_known' => false,
            'scattering_strength' => round($scatteringStrength, 3),
            'render_class' => $renderClass,
            'has_atmosphere' => $hasAtmosphere,
        ];

        return [
            'uwp' => $uwp,
            'atmosphere_code' => $atmosphere,
            'atmosphere_model' => $atmosphereModel,
            'hydrographics_code' => $hydrographics,
            'has_atmosphere' => $hasAtmosphere,
            'surface_water_allowed' => $surfaceWaterAllowed,
            'surface_hydrographics_fraction' => $surfaceWaterAllowed ? $hydrographics / 10 : 0.0,
            'ordinary_vegetation_allowed' => $vegetationAllowed,
            'solid_surface' => $solid,
        ];
    }

    public static function encodeDigit(int $value): string
    {
        return self::HEX[max(0, min(15, $value))];
    }
}
