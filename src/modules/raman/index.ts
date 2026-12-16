import type { TechniqueModule } from '../../core/types/index.ts';
import {
  RAMAN_ASSIGNMENTS,
  suggestRamanAssignments,
  type RamanAssignmentEntry,
} from './assignments.ts';
import {
  computeCancadoLaNm,
  computeRaman,
  computeRamanAslsBaseline,
  computeRamanLinearBaseline,
  computeRamanPolyAnchorBaseline,
  findClosestRamanPeak,
  removeRamanCosmicRays,
} from './compute.ts';
import { RAMAN_METHODOLOGY, ramanMethodology } from './methodology.ts';
import {
  RAMAN_BATCH_PRESETS,
  RAMAN_SAMPLE_PRESETS,
  type RamanSamplePreset,
} from './sampleData.ts';
import {
  defaultRamanParams,
  type RamanAssignmentSuggestion,
  type RamanBaselineMethod,
  type RamanDespikingParams,
  type RamanInput,
  type RamanMaterialCategory,
  type RamanNormalization,
  type RamanParams,
  type RamanPeak,
  type RamanPeakRatioParams,
  type RamanPeakRatioResult,
  type RamanResult,
  type RamanSmoothingParams,
  type ResolvedRamanParams,
} from './schema.ts';
import {
  buildRamanComparisonTableData,
  buildRamanPeaksTableData,
  buildRamanSummaryTableData,
  type RamanComparisonItem,
} from './tableAdapters.ts';

/**
 * Módulo completo de Espectroscopia Raman compatível com `TechniqueModule`.
 */
export const ramanModule: TechniqueModule<RamanInput, RamanParams, RamanResult> = {
  id: 'raman',
  name: 'Espectroscopia Raman',
  shortDescription:
    'Remoção de fundo de fluorescência, suavização Savitzky-Golay, normalização, detecção automática de picos com FWHM, razão I₁/I₂ (ex.: I_D/I_G) e atribuições vibracionais.',
  defaultParams: defaultRamanParams,
  compute: computeRaman,
  methodology: RAMAN_METHODOLOGY,
};

export {
  buildRamanComparisonTableData,
  buildRamanPeaksTableData,
  buildRamanSummaryTableData,
  computeCancadoLaNm,
  computeRaman,
  computeRamanAslsBaseline,
  computeRamanLinearBaseline,
  computeRamanPolyAnchorBaseline,
  defaultRamanParams,
  findClosestRamanPeak,
  RAMAN_ASSIGNMENTS,
  RAMAN_BATCH_PRESETS,
  RAMAN_METHODOLOGY,
  RAMAN_SAMPLE_PRESETS,
  ramanMethodology,
  removeRamanCosmicRays,
  suggestRamanAssignments,
  type RamanAssignmentEntry,
  type RamanAssignmentSuggestion,
  type RamanBaselineMethod,
  type RamanComparisonItem,
  type RamanDespikingParams,
  type RamanInput,
  type RamanMaterialCategory,
  type RamanNormalization,
  type RamanParams,
  type RamanPeak,
  type RamanPeakRatioParams,
  type RamanPeakRatioResult,
  type RamanResult,
  type RamanSamplePreset,
  type RamanSmoothingParams,
  type ResolvedRamanParams,
};
