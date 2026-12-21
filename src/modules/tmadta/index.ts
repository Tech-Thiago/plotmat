import type { TechniqueModule } from '../../core/types/index.ts';
import { computeTmaDta, resolveTmaDtaParams } from './compute.ts';
import { TMADTA_METHODOLOGY, tmadtaMethodology } from './methodology.ts';
import { TMADTA_SAMPLE_PRESETS, type TmaDtaSamplePreset } from './presets.ts';
import {
  defaultTmaDtaParams,
  type DtaEventType,
  type DtaExoDirection,
  type DtaGlassTransitionStep,
  type DtaResult,
  type DtaSignalUnit,
  type DtaThermalEvent,
  type ResolvedTmaDtaParams,
  type TmaDisplacementUnit,
  type TmaDtaInput,
  type TmaDtaMode,
  type TmaDtaParams,
  type TmaDtaResult,
  type TmaDtaSmoothingParams,
  type TmaDtaTempUnit,
  type TmaGlassTransitionResult,
  type TmaLinearSegmentFit,
  type TmaResult,
} from './schema.ts';
import {
  buildTmaDtaCsvMetadataHeader,
  buildTmaDtaDetailsTableData,
  buildTmaDtaMaterialsMethodsText,
  buildTmaDtaProcessedCsv,
  formatDtaAreaUnit,
  formatDtaUnit,
  formatTmaTgUncertainty,
} from './tableAdapters.ts';

/**
 * Módulo completo de Análise Termomecânica (TMA / Dilatometria) e Análise Térmica Diferencial (DTA).
 */
export const tmadtaModule: TechniqueModule<
  TmaDtaInput,
  TmaDtaParams,
  TmaDtaResult
> = {
  id: 'tmadta',
  name: 'TMA / DTA',
  shortDescription:
    'Dilatometria/TMA (CTE secante ASTM E831, OLS, CTE diferencial e T_g ASTM E1545 com σ_Tg) e Análise Térmica Diferencial DTA (T_onset ASTM E794, eventos endo/exo e degrau de T_g).',
  defaultParams: defaultTmaDtaParams,
  compute: computeTmaDta,
  methodology: TMADTA_METHODOLOGY,
};

export {
  buildTmaDtaCsvMetadataHeader,
  buildTmaDtaDetailsTableData,
  buildTmaDtaMaterialsMethodsText,
  buildTmaDtaProcessedCsv,
  computeTmaDta,
  defaultTmaDtaParams,
  formatDtaAreaUnit,
  formatDtaUnit,
  formatTmaTgUncertainty,
  resolveTmaDtaParams,
  TMADTA_METHODOLOGY,
  TMADTA_SAMPLE_PRESETS,
  tmadtaMethodology,
  type DtaEventType,
  type DtaExoDirection,
  type DtaGlassTransitionStep,
  type DtaResult,
  type DtaSignalUnit,
  type DtaThermalEvent,
  type ResolvedTmaDtaParams,
  type TmaDisplacementUnit,
  type TmaDtaInput,
  type TmaDtaMode,
  type TmaDtaParams,
  type TmaDtaResult,
  type TmaDtaSamplePreset,
  type TmaDtaSmoothingParams,
  type TmaDtaTempUnit,
  type TmaGlassTransitionResult,
  type TmaLinearSegmentFit,
  type TmaResult,
};
