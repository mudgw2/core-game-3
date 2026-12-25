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

        $composition = self::compositionEstimate($world, $atmosphere, $compositionFamily);
        $atmosphereModel = [
            'model' => 'traveller_uwp_atmosphere_estimate_v2',
            'code' => $atmosphere,
            'classification' => $atmosphereClass,
            'pressure_atm_estimate' => $pressureAtm,
            'pressure_is_estimated' => true,
            'composition_family' => $compositionFamily,
            'composition_is_known' => false,
            'composition' => $composition,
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

    /**
     * Seeded visual chemistry estimates. UWP does not encode gas composition;
     * these mixtures are explicit procedural guesses, never canonical facts.
     */
    private static function compositionEstimate(array $world, int $atmosphere, string $family): array
    {
        $seed = trim((string)($world['seed'] ?? $world['id'] ?? $world['uwp'] ?? 'unseeded-world'));
        $variant = hexdec(substr(hash('sha256', "CORE-ATMOSPHERE-CHEMISTRY-V1\\n" . $seed), 0, 2)) % 2;
        $profiles = [
            'none' => [
                'status' => 'vacuum', 'gases' => [],
                'tint' => [0.72, 0.82, 1.0],
            ],
            'trace_gases' => [
                'status' => 'estimated_trace_mixture',
                'gases' => [['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 70.0], ['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 25.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 5.0]],
                'tint' => [0.78, 0.72, 0.62],
            ],
            'thin_tainted' => [
                'status' => 'estimated_tainted_mixture',
                'gases' => [['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 78.0], ['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 18.0], ['name' => 'sulfur_dioxide', 'formula' => 'SO2', 'volume_percent' => 4.0]],
                'tint' => [0.92, 0.78, 0.52],
            ],
            'thin' => [
                'status' => 'estimated_thin_mixture',
                'gases' => [['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 78.0], ['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 20.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 2.0]],
                'tint' => [0.72, 0.84, 1.0],
            ],
            'nitrogen_rich_possible' => [
                'status' => 'estimated_nitrogen_rich_mixture',
                'gases' => [['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 88.0], ['name' => 'oxygen', 'formula' => 'O2', 'volume_percent' => 10.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 2.0]],
                'tint' => [0.66, 0.82, 1.0],
            ],
            'temperate_mixed_gas' => [
                'status' => 'estimated_mixed_mixture',
                'gases' => $variant === 0
                    ? [['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 78.0], ['name' => 'oxygen', 'formula' => 'O2', 'volume_percent' => 21.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 1.0]]
                    : [['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 82.0], ['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 17.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 1.0]],
                'tint' => $variant === 0 ? [0.58, 0.78, 1.0] : [0.78, 0.82, 0.92],
            ],
            'tainted_mixed_gas' => [
                'status' => 'estimated_tainted_mixture',
                'gases' => [['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 68.0], ['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 25.0], ['name' => 'sulfur_dioxide', 'formula' => 'SO2', 'volume_percent' => 7.0]],
                'tint' => [0.88, 0.78, 0.56],
            ],
            'dense_mixed_gas' => [
                'status' => 'estimated_dense_mixture',
                'gases' => $variant === 0
                    ? [['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 82.0], ['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 16.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 2.0]]
                    : [['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 76.0], ['name' => 'oxygen', 'formula' => 'O2', 'volume_percent' => 20.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 4.0]],
                'tint' => $variant === 0 ? [0.88, 0.76, 0.62] : [0.62, 0.78, 0.92],
            ],
            'tainted_dense_gas' => [
                'status' => 'estimated_tainted_dense_mixture',
                'gases' => [['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 70.0], ['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 20.0], ['name' => 'sulfur_dioxide', 'formula' => 'SO2', 'volume_percent' => 10.0]],
                'tint' => [0.92, 0.72, 0.46],
            ],
            'exotic_or_unbreathable' => [
                'status' => 'estimated_exotic_mixture',
                'gases' => [['name' => 'methane', 'formula' => 'CH4', 'volume_percent' => 45.0], ['name' => 'ammonia', 'formula' => 'NH3', 'volume_percent' => 35.0], ['name' => 'hydrogen', 'formula' => 'H2', 'volume_percent' => 20.0]],
                'tint' => [0.52, 0.88, 0.86],
            ],
            'corrosive_gas' => [
                'status' => 'estimated_corrosive_mixture',
                'gases' => [['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 65.0], ['name' => 'sulfur_dioxide', 'formula' => 'SO2', 'volume_percent' => 25.0], ['name' => 'hydrogen_chloride', 'formula' => 'HCl', 'volume_percent' => 10.0]],
                'tint' => [0.94, 0.78, 0.38],
            ],
            'reactive_or_insidious_gas' => [
                'status' => 'estimated_reactive_mixture',
                'gases' => [['name' => 'methane', 'formula' => 'CH4', 'volume_percent' => 40.0], ['name' => 'ammonia', 'formula' => 'NH3', 'volume_percent' => 35.0], ['name' => 'hydrogen_sulfide', 'formula' => 'H2S', 'volume_percent' => 25.0]],
                'tint' => [0.72, 0.82, 0.48],
            ],
            'dense_high_pressure_gas' => [
                'status' => 'estimated_high_pressure_mixture',
                'gases' => [['name' => 'hydrogen', 'formula' => 'H2', 'volume_percent' => 72.0], ['name' => 'helium', 'formula' => 'He', 'volume_percent' => 24.0], ['name' => 'methane', 'formula' => 'CH4', 'volume_percent' => 4.0]],
                'tint' => [0.72, 0.82, 0.98],
            ],
            'thin_low_pressure_gas' => [
                'status' => 'estimated_thin_low_pressure_mixture',
                'gases' => [['name' => 'carbon_dioxide', 'formula' => 'CO2', 'volume_percent' => 92.0], ['name' => 'nitrogen', 'formula' => 'N2', 'volume_percent' => 7.0], ['name' => 'argon', 'formula' => 'Ar', 'volume_percent' => 1.0]],
                'tint' => [0.84, 0.70, 0.58],
            ],
            'unclassified_gas_mixture' => [
                'status' => 'unclassified',
                'gases' => [],
                'tint' => [0.78, 0.78, 0.82],
            ],
        ];
        $profile = $profiles[$family] ?? $profiles['unclassified_gas_mixture'];
        return [
            'status' => $atmosphere === 0 ? 'vacuum' : $profile['status'],
            'source' => 'seeded_visual_estimate',
            'is_canonical_chemistry' => false,
            'volume_percent_is_estimated' => true,
            'gases' => $profile['gases'],
            'visual_tint_rgb' => $profile['tint'],
        ];
    }

    public static function encodeDigit(int $value): string
    {
        return self::HEX[max(0, min(15, $value))];
    }
}
