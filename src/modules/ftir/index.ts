import type { TechniqueModule } from '../../core/types/index.ts';
import {
  FTIR_ASSIGNMENTS,
  suggestAssignments,
  type FtirAssignmentEntry,
} from './assignments.ts';
import {
  computeFtir,
  computeFtirSnipBaseline,
  computeRubberbandBaseline,
  detectFtirInputMode,
} from './compute.ts';
import { FTIR_METHODOLOGY, ftirMethodology } from './methodology.ts';
import {
  defaultFtirParams,
  type FtirAssignmentSuggestion,
  type FtirAtrCorrectionParams,
  type FtirBand,
  type FtirBandProfile,
  type FtirBandRatioMode,
  type FtirBandRatioParams,
  type FtirBandRatioResult,
  type FtirBaselineMethod,
  type FtirDetectedMode,
  type FtirDisplayMode,
  type FtirInput,
  type FtirInputMode,
  type FtirIntensityClass,
  type FtirMaterialCategory,
  type FtirNormalization,
  type FtirParams,
  type FtirResult,
  type FtirSmoothingParams,
  type FtirWidthClass,
  type ResolvedFtirAtrCorrectionParams,
  type ResolvedFtirParams,
} from './schema.ts';
import {
  FTIR_BATCH_PRESETS,
  FTIR_SAMPLE_PRESETS,
  type FtirSamplePreset,
} from './sampleData.ts';
import {
  buildFtirBandsTableData,
  buildFtirSummaryTableData,
} from './tableAdapters.ts';

/**
 * Módulo completo de Espectroscopia no Infravermelho por Transformada de Fourier (FTIR)
 * compatível com `TechniqueModule`.
 */
export const ftirModule: TechniqueModule<FtirInput, FtirParams, FtirResult> = {
  id: 'ftir',
  name: 'Infravermelho (FTIR)',
  shortDescription:
    'Conversão %T ↔ A, correção ATR, máscara de CO₂, linha de base Rubberband/SNIP, deconvolução local de bandas, razão de bandas e atribuições preliminares.',
  defaultParams: defaultFtirParams,
  compute: computeFtir,
  methodology: FTIR_METHODOLOGY,
};

export {
  buildFtirBandsTableData,
  buildFtirSummaryTableData,
  computeFtir,
  computeFtirSnipBaseline,
  computeRubberbandBaseline,
  defaultFtirParams,
  detectFtirInputMode,
  FTIR_ASSIGNMENTS,
  FTIR_BATCH_PRESETS,
  FTIR_METHODOLOGY,
  FTIR_SAMPLE_PRESETS,
  ftirMethodology,
  suggestAssignments,
  type FtirAssignmentEntry,
  type FtirAssignmentSuggestion,
  type FtirAtrCorrectionParams,
  type FtirBand,
  type FtirBandProfile,
  type FtirBandRatioMode,
  type FtirBandRatioParams,
  type FtirBandRatioResult,
  type FtirBaselineMethod,
  type FtirDetectedMode,
  type FtirDisplayMode,
  type FtirInput,
  type FtirInputMode,
  type FtirIntensityClass,
  type FtirMaterialCategory,
  type FtirNormalization,
  type FtirParams,
  type FtirResult,
  type FtirSamplePreset,
  type FtirSmoothingParams,
  type FtirWidthClass,
  type ResolvedFtirAtrCorrectionParams,
  type ResolvedFtirParams,
};
