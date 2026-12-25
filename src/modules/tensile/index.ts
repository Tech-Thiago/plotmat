import type { TechniqueModule } from '../../core/types/index.ts';
import { computeTensile } from './compute.ts';
import { tensileMethodology } from './methodology.ts';
import {
  defaultTensileParams,
  type HollomonFitResult,
  type HollomonStatus,
  type TensileForceDisplacementInput,
  type TensileInput,
  type TensileInputMode,
  type TensileModulusLine,
  type TensileModulusMode,
  type TensileOffsetLine,
  type TensileParams,
  type TensileResult,
  type TensileSmoothingParams,
  type TensileSpecimen,
  type TensileStressStrainInput,
  type TensileYieldMode,
} from './schema.ts';
import {
  buildIndividualSpecimensTableData,
  buildReplicatesTensileTableData,
  buildSingleTensileTableData,
  buildTensileMaterialsMethodsText,
  type ReplicateSpecimenTableInput,
  type SingleTensileTableOptions,
} from './tableAdapters.ts';

/**
 * Módulo completo de Ensaio de Tração registrado na plataforma.
 */
export const tensileModule: TechniqueModule<
  TensileInput,
  TensileParams,
  TensileResult
> = {
  id: 'tensile',
  name: 'Ensaio de Tração',
  shortDescription:
    'Análise de curvas força-deslocamento ou tensão-deformação para determinação de módulo elástico, escoamento (offset), UTS e tenacidade.',
  defaultParams: defaultTensileParams,
  compute: computeTensile,
  methodology: tensileMethodology,
};

export {
  buildIndividualSpecimensTableData,
  buildReplicatesTensileTableData,
  buildSingleTensileTableData,
  buildTensileMaterialsMethodsText,
  computeTensile,
  defaultTensileParams,
  tensileMethodology,
  type HollomonFitResult,
  type HollomonStatus,
  type ReplicateSpecimenTableInput,
  type SingleTensileTableOptions,
  type TensileForceDisplacementInput,
  type TensileInput,
  type TensileInputMode,
  type TensileModulusLine,
  type TensileModulusMode,
  type TensileOffsetLine,
  type TensileParams,
  type TensileResult,
  type TensileSmoothingParams,
  type TensileSpecimen,
  type TensileStressStrainInput,
  type TensileYieldMode,
};
