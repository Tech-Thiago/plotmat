import type { TechniqueModule } from '../../core/types/index.ts';
import { computeThermal } from './compute.ts';
import { THERMAL_METHODOLOGY, thermalMethodology } from './methodology.ts';
import {
  THERMAL_SAMPLE_PRESETS,
  type ThermalSamplePreset,
} from './sampleData.ts';
import {
  defaultThermalParams,
  type DscAnalysis,
  type DscCrystallinity,
  type DscGlassTransition,
  type DscPeak,
  type ResolvedThermalParams,
  type TgaAnalysis,
  type TgaStep,
  type ThermalDetectedMassUnit,
  type ThermalDscEventType,
  type ThermalDscPeakRole,
  type ThermalHeatFlowConvention,
  type ThermalHeatFlowUnit,
  type ThermalInput,
  type ThermalMassUnit,
  type ThermalMode,
  type ThermalParams,
  type ThermalResult,
  type ThermalSmoothingParams,
  type ThermalTemperatureUnit,
} from './schema.ts';
import {
  buildDscEventsTableData,
  buildDscSummaryTableData,
  buildTgaStepsTableData,
  buildTgaSummaryTableData,
} from './tableAdapters.ts';

/**
 * Módulo completo de Análise Térmica (TGA/DTG e DSC) compatível com `TechniqueModule`.
 */
export const thermalModule: TechniqueModule<
  ThermalInput,
  ThermalParams,
  ThermalResult
> = {
  id: 'thermal',
  name: 'Análise Térmica (TGA / DSC)',
  shortDescription:
    'Termogravimetria (DTG Savitzky-Golay, T_5%/T_10%/T_50%, etapas e T_onset ASTM E1131) e DSC (Tg half-height, Tc/Tm, entalpias ΔH e cristalinidade Xc%).',
  defaultParams: defaultThermalParams,
  compute: computeThermal,
  methodology: THERMAL_METHODOLOGY,
};

export {
  buildDscEventsTableData,
  buildDscSummaryTableData,
  buildTgaStepsTableData,
  buildTgaSummaryTableData,
  computeThermal,
  defaultThermalParams,
  THERMAL_METHODOLOGY,
  THERMAL_SAMPLE_PRESETS,
  thermalMethodology,
  type DscAnalysis,
  type DscCrystallinity,
  type DscGlassTransition,
  type DscPeak,
  type ResolvedThermalParams,
  type TgaAnalysis,
  type TgaStep,
  type ThermalDetectedMassUnit,
  type ThermalDscEventType,
  type ThermalDscPeakRole,
  type ThermalHeatFlowConvention,
  type ThermalHeatFlowUnit,
  type ThermalInput,
  type ThermalMassUnit,
  type ThermalMode,
  type ThermalParams,
  type ThermalResult,
  type ThermalSamplePreset,
  type ThermalSmoothingParams,
  type ThermalTemperatureUnit,
};

// Cinética Térmica (Kissinger, Isoconversional OFW/KAS e Avrami/JMAK)
export {
  buildKineticsCsvMetadataHeader,
  buildKineticsDetailsLatex,
  buildKineticsDetailsTableData,
  buildKineticsDetailsTsv,
  buildKineticsMaterialsMethodsText,
  buildKineticsProcessedCsv,
  formatKineticsModeLabel,
} from './kineticsAdapters.ts';
export {
  computeAvrami,
  computeIsoconversional,
  computeKissinger,
} from './kineticsCompute.ts';
export {
  AVRAMI_PP_ISOTHERMAL_PRESET,
  getKineticsPresetsByMode,
  ISOCONVERSIONAL_TGA_PRESET,
  KINETICS_SAMPLE_PRESETS,
  KISSINGER_ASTM_E698_PRESET,
  type KineticsSamplePreset,
} from './kineticsPresets.ts';
export {
  defaultAvramiParams,
  defaultIsoconversionalParams,
  defaultKissingerParams,
  GAS_CONSTANT_R,
  KELVIN_OFFSET,
  type AvramiCurvePoint,
  type AvramiFractionInput,
  type AvramiInput,
  type AvramiParams,
  type AvramiResult,
  type AvramiTimeUnit,
  type IsoconversionalAlphaResult,
  type IsoconversionalCurveInput,
  type IsoconversionalCurveProcessed,
  type IsoconversionalInput,
  type IsoconversionalLinePoint,
  type IsoconversionalParams,
  type IsoconversionalResult,
  type IsoconversionalValueType,
  type KineticsBetaUnit,
  type KineticsMode,
  type KineticsResult,
  type KineticsTempUnit,
  type KissingerInput,
  type KissingerParams,
  type KissingerPlotPoint,
  type KissingerPointInput,
  type KissingerResult,
  type ResolvedAvramiParams,
  type ResolvedIsoconversionalParams,
  type ResolvedKissingerParams,
} from './kineticsSchema.ts';
