import type { TechniqueModule } from '../../core/types/index.ts';
import {
  classifyWearRate,
  computeSphericalCapVolumeMm3,
  computeTribology,
  resolveTribologyParams,
} from './compute.ts';
import {
  TRIBOLOGY_METHODOLOGY,
  tribologyMethodology,
} from './methodology.ts';
import {
  TRIBOLOGY_SAMPLE_PRESETS,
  type TribologySamplePreset,
} from './presets.ts';
import {
  defaultTribologyParams,
  type FlankWearPoint,
  type FlankWearResult,
  type FrictionWearPoint,
  type FrictionWearResult,
  type ResolvedTribologyParams,
  type SteadyStateMode,
  type TaylorLifePoint,
  type TaylorLifeResult,
  type TaylorXColumnType,
  type TribologyInput,
  type TribologyMode,
  type TribologyParams,
  type TribologyResult,
  type TribologyXAxisType,
  type TribologyYInputType,
  type WearCalcMethod,
  type WearRateResult,
  type WearSeverityClass,
} from './schema.ts';
import {
  buildTribologyComparisonLatex,
  buildTribologyComparisonTableData,
  buildTribologyComparisonTsv,
  buildTribologyCsvMetadataHeader,
  buildTribologyDetailsLatex,
  buildTribologyDetailsTableData,
  buildTribologyDetailsTsv,
  buildTribologyMaterialsMethodsText,
  buildTribologyProcessedCsv,
  formatTribologyModeLabel,
  type TribologyComparisonEntry,
} from './tableAdapters.ts';

/**
 * Módulo independente de Tribologia & Usinagem (ASTM G99 & ISO 3685).
 */
export const tribologyModule: TechniqueModule<
  TribologyInput,
  TribologyParams,
  TribologyResult
> = {
  id: 'tribology',
  name: 'Tribologia & Usinagem',
  shortDescription:
    'Ensaio pino-sobre-disco (ASTM G99: atrito estacionário, running-in, calota esférica e Archard), equação de vida de Taylor e desgaste de flanco V_B (ISO 3685).',
  defaultParams: defaultTribologyParams,
  compute: computeTribology,
  methodology: TRIBOLOGY_METHODOLOGY,
};

export {
  buildTribologyComparisonLatex,
  buildTribologyComparisonTableData,
  buildTribologyComparisonTsv,
  buildTribologyCsvMetadataHeader,
  buildTribologyDetailsLatex,
  buildTribologyDetailsTableData,
  buildTribologyDetailsTsv,
  buildTribologyMaterialsMethodsText,
  buildTribologyProcessedCsv,
  classifyWearRate,
  computeSphericalCapVolumeMm3,
  computeTribology,
  defaultTribologyParams,
  formatTribologyModeLabel,
  resolveTribologyParams,
  TRIBOLOGY_METHODOLOGY,
  TRIBOLOGY_SAMPLE_PRESETS,
  tribologyMethodology,
  type FlankWearPoint,
  type FlankWearResult,
  type FrictionWearPoint,
  type FrictionWearResult,
  type ResolvedTribologyParams,
  type SteadyStateMode,
  type TaylorLifePoint,
  type TaylorLifeResult,
  type TaylorXColumnType,
  type TribologyComparisonEntry,
  type TribologyInput,
  type TribologyMode,
  type TribologyParams,
  type TribologyResult,
  type TribologySamplePreset,
  type TribologyXAxisType,
  type TribologyYInputType,
  type WearCalcMethod,
  type WearRateResult,
  type WearSeverityClass,
};
