import type { TechniqueModule } from '../../core/types/index.ts';
import {
  computeFordCupKinematicCSt,
  computeViscometry,
  resolveViscometryParams,
} from './compute.ts';
import {
  VISCOMETRY_METHODOLOGY,
  viscometryMethodology,
} from './methodology.ts';
import {
  assayGroupToViscometryInput,
  extractDateDDMMYYYY,
  extractFordCupOrifice,
  splitViscometryAppCsv,
  type SplitViscometryCsvResult,
  type ViscometryAssayGroup,
  type ViscometryCsvFormat,
} from './parser.ts';
import {
  VISCOMETRY_SAMPLE_PRESETS,
  type ViscometrySamplePreset,
} from './presets.ts';
import {
  ASTM_D1200_FORD_CUPS,
  defaultViscometryParams,
  GAS_CONSTANT_R,
  type AstmD1200PointStatus,
  type ConcreteFordCupOrifice,
  type FordCupOrifice,
  type FordCupRecommendation,
  type FordCupSpec,
  type ResolvedViscometryParams,
  type ViscometryArrheniusFit,
  type ViscometryAstmCompliance,
  type ViscometryFormulaConsistency,
  type ViscometryInput,
  type ViscometryInputType,
  type ViscometryParams,
  type ViscometryParsedRow,
  type ViscometryPoint,
  type ViscometryQuantityStats,
  type ViscometryResult,
  type ViscometryTempUnit,
  type ViscometryVerdict,
} from './schema.ts';
import {
  buildViscometryComparisonLatex,
  buildViscometryComparisonTableData,
  buildViscometryComparisonTsv,
  buildViscometryCsvMetadataHeader,
  buildViscometryDetailsLatex,
  buildViscometryDetailsTableData,
  buildViscometryDetailsTsv,
  buildViscometryMaterialsMethodsText,
  buildViscometryProcessedCsv,
  formatAstmStatusLabel,
  formatVerdictLabel,
  type ViscometryComparisonEntry,
} from './tableAdapters.ts';

/**
 * Módulo independente de Viscosimetria / Copo Ford (ASTM D1200) & Arrhenius.
 */
export const viscometryModule: TechniqueModule<
  ViscometryInput,
  ViscometryParams,
  ViscometryResult
> = {
  id: 'viscometry',
  name: 'Viscosimetria',
  shortDescription:
    'Viscosimetria em Copo Ford (ASTM D1200, orifícios nº 1–5), auditoria técnica de repetibilidade/outliers, separação multi-ensaio por CSV e modelo térmico de Arrhenius.',
  defaultParams: defaultViscometryParams,
  compute: computeViscometry,
  methodology: VISCOMETRY_METHODOLOGY,
};

export {
  assayGroupToViscometryInput,
  ASTM_D1200_FORD_CUPS,
  buildViscometryComparisonLatex,
  buildViscometryComparisonTableData,
  buildViscometryComparisonTsv,
  buildViscometryCsvMetadataHeader,
  buildViscometryDetailsLatex,
  buildViscometryDetailsTableData,
  buildViscometryDetailsTsv,
  buildViscometryMaterialsMethodsText,
  buildViscometryProcessedCsv,
  computeFordCupKinematicCSt,
  computeViscometry,
  defaultViscometryParams,
  extractDateDDMMYYYY,
  extractFordCupOrifice,
  formatAstmStatusLabel,
  formatVerdictLabel,
  GAS_CONSTANT_R,
  resolveViscometryParams,
  splitViscometryAppCsv,
  VISCOMETRY_METHODOLOGY,
  VISCOMETRY_SAMPLE_PRESETS,
  viscometryMethodology,
  type AstmD1200PointStatus,
  type ConcreteFordCupOrifice,
  type FordCupOrifice,
  type FordCupRecommendation,
  type FordCupSpec,
  type ResolvedViscometryParams,
  type SplitViscometryCsvResult,
  type ViscometryArrheniusFit,
  type ViscometryAssayGroup,
  type ViscometryAstmCompliance,
  type ViscometryComparisonEntry,
  type ViscometryCsvFormat,
  type ViscometryFormulaConsistency,
  type ViscometryInput,
  type ViscometryInputType,
  type ViscometryParams,
  type ViscometryParsedRow,
  type ViscometryPoint,
  type ViscometryQuantityStats,
  type ViscometryResult,
  type ViscometrySamplePreset,
  type ViscometryTempUnit,
  type ViscometryVerdict,
};
