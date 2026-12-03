import type { TechniqueModule } from '../../core/types/index.ts';
import { computeSnipBaseline, computeXrd, stripKa2Rachinger } from './compute.ts';
import { XRD_METHODOLOGY, xrdMethodology } from './methodology.ts';
import {
  defaultXrdParams,
  getKa2WavelengthAngstrom,
  resolveXrdWavelength,
  XRD_RADIATION_INFO,
  type ResolvedXrdParams,
  type XrdBaselineMethod,
  type XrdBroadeningCorrection,
  type XrdInput,
  type XrdNormalization,
  type XrdParams,
  type XrdPeak,
  type XrdPeakProfile,
  type XrdRadiation,
  type XrdRadiationInfo,
  type XrdResult,
  type XrdScherrerSummary,
  type XrdSmoothingParams,
  type XrdWilliamsonHallPoint,
  type XrdWilliamsonHallResult,
} from './schema.ts';
import {
  buildXrdPeaksTableData,
  buildXrdSummaryTableData,
} from './tableAdapters.ts';
import {
  XRD_BATCH_PRESETS,
  XRD_SAMPLE_PRESETS,
  type XrdSamplePreset,
} from './sampleData.ts';

/**
 * Módulo completo de Difração de Raios X (DRX) compatível com `TechniqueModule`.
 */
export const xrdModule: TechniqueModule<XrdInput, XrdParams, XrdResult> = {
  id: 'xrd',
  name: 'Difração de Raios X (DRX)',
  shortDescription:
    'Remoção de fundo SNIP, ajuste local de picos (Pseudo-Voigt), Lei de Bragg (d_hkl), equação de Scherrer, gráfico de Williamson-Hall e índice de cristalinidade.',
  defaultParams: defaultXrdParams,
  compute: computeXrd,
  methodology: XRD_METHODOLOGY,
};

export {
  buildXrdPeaksTableData,
  buildXrdSummaryTableData,
  computeSnipBaseline,
  computeXrd,
  defaultXrdParams,
  getKa2WavelengthAngstrom,
  resolveXrdWavelength,
  stripKa2Rachinger,
  XRD_BATCH_PRESETS,
  XRD_METHODOLOGY,
  XRD_RADIATION_INFO,
  XRD_SAMPLE_PRESETS,
  xrdMethodology,
  type ResolvedXrdParams,
  type XrdBaselineMethod,
  type XrdBroadeningCorrection,
  type XrdInput,
  type XrdNormalization,
  type XrdParams,
  type XrdPeak,
  type XrdPeakProfile,
  type XrdRadiation,
  type XrdRadiationInfo,
  type XrdResult,
  type XrdSamplePreset,
  type XrdScherrerSummary,
  type XrdSmoothingParams,
  type XrdWilliamsonHallPoint,
  type XrdWilliamsonHallResult,
};
