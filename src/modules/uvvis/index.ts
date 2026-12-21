import type { TechniqueModule } from '../../core/types/index.ts';
import {
  computeUvVis,
  computeUvVisBatchSummary,
  HC_EV_NM,
  LN_10,
} from './compute.ts';
import { UVVIS_METHODOLOGY, uvvisMethodology } from './methodology.ts';
import {
  buildUvVisBatchTableData,
  buildUvVisCsvMetadataHeader,
  buildUvVisMaterialsMethodsText,
  buildUvVisProcessedCsv,
  buildUvVisSingleTableData,
  buildUvVisTableData,
} from './tableAdapters.ts';
import {
  UVVIS_SAMPLE_PRESETS,
  UVVIS_ZNO_BATCH_PRESETS,
  type UvVisSamplePreset,
} from './sampleData.ts';
import {
  defaultUvVisParams,
  getTaucTransitionInfo,
  inferUvVisQuantityFromHeader,
  type TaucTransitionInfo,
  type TaucTransitionType,
  type UvVisBaselineMode,
  type UvVisBatchItem,
  type UvVisBatchSummary,
  type UvVisComputeResult,
  type UvVisInput,
  type UvVisParams,
  type UvVisPeak,
  type UvVisQuantity,
  type UvVisSmoothingParams,
  type UvVisTaucBaselineMode,
  type UvVisTaucResult,
  type UvVisWarning,
} from './schema.ts';

/**
 * Módulo completo de Espectroscopia UV-Vis / Tauc Plot compatível com `TechniqueModule`.
 */
export const uvvisModule: TechniqueModule<
  UvVisInput,
  UvVisParams,
  UvVisComputeResult
> = {
  id: 'uvvis',
  name: 'Espectroscopia UV-Vis',
  shortDescription:
    'Conversão para hν e Kubelka-Munk, detecção de picos (λ_max) e determinação de band gap óptico pelo método de Tauc.',
  defaultParams: defaultUvVisParams,
  compute: (input, params) => computeUvVis(input.rawWavelength, input.rawY, params),
  methodology: UVVIS_METHODOLOGY,
};

export {
  buildUvVisBatchTableData,
  buildUvVisCsvMetadataHeader,
  buildUvVisMaterialsMethodsText,
  buildUvVisProcessedCsv,
  buildUvVisSingleTableData,
  buildUvVisTableData,
  computeUvVis,
  computeUvVisBatchSummary,
  defaultUvVisParams,
  getTaucTransitionInfo,
  HC_EV_NM,
  inferUvVisQuantityFromHeader,
  LN_10,
  UVVIS_METHODOLOGY,
  UVVIS_SAMPLE_PRESETS,
  UVVIS_ZNO_BATCH_PRESETS,
  uvvisMethodology,
  type TaucTransitionInfo,
  type TaucTransitionType,
  type UvVisBaselineMode,
  type UvVisBatchItem,
  type UvVisBatchSummary,
  type UvVisComputeResult,
  type UvVisInput,
  type UvVisParams,
  type UvVisPeak,
  type UvVisQuantity,
  type UvVisSamplePreset,
  type UvVisSmoothingParams,
  type UvVisTaucBaselineMode,
  type UvVisTaucResult,
  type UvVisWarning,
};
