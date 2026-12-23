import type { TechniqueModule } from '../../core/types/index.ts';
import {
  classifyPowerLawIndex,
  computeRheology,
  formatFlowClassificationLabel,
  resolveRheologyParams,
} from './compute.ts';
import { RHEOLOGY_METHODOLOGY, rheologyMethodology } from './methodology.ts';
import {
  RHEOLOGY_SAMPLE_PRESETS,
  type RheologySamplePreset,
} from './presets.ts';
import {
  defaultRheologyParams,
  type ConcreteRheologyModelId,
  type FlowBehaviorClassification,
  type FlowInputType,
  type FlowModelFit,
  type FlowModelParameters,
  type FlowResult,
  type FlowStressUnit,
  type FlowViscosityUnit,
  type OscillatoryAmpUnit,
  type OscillatoryCrossover,
  type OscillatoryDominantBehavior,
  type OscillatoryFreqUnit,
  type OscillatoryLvrResult,
  type OscillatoryModulusUnit,
  type OscillatoryResult,
  type OscillatorySubtype,
  type ResolvedRheologyParams,
  type RheologyInput,
  type RheologyMode,
  type RheologyModelId,
  type RheologyParams,
  type RheologyResult,
} from './schema.ts';
import {
  buildRheologyCsvMetadataHeader,
  buildRheologyDetailsTableData,
  buildRheologyMaterialsMethodsText,
  buildRheologyProcessedCsv,
  formatFlowModelParametersSummary,
} from './tableAdapters.ts';

/**
 * Módulo completo de Reologia (Curvas de Fluxo/Viscosidade e Ensaios Oscilatórios).
 */
export const rheologyModule: TechniqueModule<
  RheologyInput,
  RheologyParams,
  RheologyResult
> = {
  id: 'rheology',
  name: 'Reologia',
  shortDescription:
    'Curvas de fluxo e viscosidade (Newtoniano, Lei de Potência, Bingham, Herschel–Bulkley LM e Casson) e ensaios oscilatórios (G\', G\'\', tan δ, |η*|, crossover e LVR).',
  defaultParams: defaultRheologyParams,
  compute: computeRheology,
  methodology: RHEOLOGY_METHODOLOGY,
};

export {
  buildRheologyCsvMetadataHeader,
  buildRheologyDetailsTableData,
  buildRheologyMaterialsMethodsText,
  buildRheologyProcessedCsv,
  classifyPowerLawIndex,
  computeRheology,
  defaultRheologyParams,
  formatFlowClassificationLabel,
  formatFlowModelParametersSummary,
  resolveRheologyParams,
  RHEOLOGY_METHODOLOGY,
  RHEOLOGY_SAMPLE_PRESETS,
  rheologyMethodology,
  type ConcreteRheologyModelId,
  type FlowBehaviorClassification,
  type FlowInputType,
  type FlowModelFit,
  type FlowModelParameters,
  type FlowResult,
  type FlowStressUnit,
  type FlowViscosityUnit,
  type OscillatoryAmpUnit,
  type OscillatoryCrossover,
  type OscillatoryDominantBehavior,
  type OscillatoryFreqUnit,
  type OscillatoryLvrResult,
  type OscillatoryModulusUnit,
  type OscillatoryResult,
  type OscillatorySubtype,
  type ResolvedRheologyParams,
  type RheologyInput,
  type RheologyMode,
  type RheologyModelId,
  type RheologyParams,
  type RheologyResult,
  type RheologySamplePreset,
};
