import {
  computeDescriptiveStats,
  linearRegression,
} from '../../core/math/index.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  ASTM_D1200_FORD_CUPS,
  defaultViscometryParams,
  GAS_CONSTANT_R,
  type AstmD1200PointStatus,
  type ConcreteFordCupOrifice,
  type FordCupRecommendation,
  type ResolvedViscometryParams,
  type ViscometryArrheniusFit,
  type ViscometryAstmCompliance,
  type ViscometryFormulaConsistency,
  type ViscometryInput,
  type ViscometryParams,
  type ViscometryParsedRow,
  type ViscometryPoint,
  type ViscometryQuantityStats,
  type ViscometryResult,
  type ViscometryVerdict,
} from './schema.ts';

const FORD_CUP_ORDER: readonly ConcreteFordCupOrifice[] = ['1', '2', '3', '4', '5'];

/**
 * Resolve os parâmetros opcionais do módulo de Viscosimetria aplicando defaults seguros.
 */
export function resolveViscometryParams(
  params?: ViscometryParams,
): ResolvedViscometryParams {
  const defaultDensity =
    params?.defaultDensityGCm3 !== undefined &&
    Number.isFinite(params.defaultDensityGCm3) &&
    params.defaultDensityGCm3 > 0
      ? params.defaultDensityGCm3
      : defaultViscometryParams.defaultDensityGCm3;

  const referenceTempC =
    params?.referenceTempC !== undefined && Number.isFinite(params.referenceTempC)
      ? params.referenceTempC
      : defaultViscometryParams.referenceTempC;

  return {
    tempUnit: params?.tempUnit ?? defaultViscometryParams.tempUnit,
    inputType: params?.inputType ?? defaultViscometryParams.inputType,
    fordCupOrifice:
      params?.fordCupOrifice ?? defaultViscometryParams.fordCupOrifice,
    defaultDensityGCm3: defaultDensity,
    referenceTempC,
    onlyPinned: params?.onlyPinned ?? defaultViscometryParams.onlyPinned,
  };
}

/**
 * Calcula a viscosidade cinemática ν (cSt) pela equação normativa ASTM D1200
 * para o orifício de Copo Ford informado: ν = a·(t − t₀).
 */
export function computeFordCupKinematicCSt(
  orifice: ConcreteFordCupOrifice,
  effluxTimeS: number,
): number {
  const spec = ASTM_D1200_FORD_CUPS[orifice];
  return spec.slope * (effluxTimeS - spec.offsetS);
}

function toQuantityStats(
  values: readonly (number | null | undefined)[],
): ViscometryQuantityStats {
  const s = computeDescriptiveStats(values);
  return {
    count: s.count,
    mean: s.mean,
    std: s.sampleStdDev,
    cvPct: s.cvPercent,
    min: s.min,
    max: s.max,
  };
}

function computeMedian(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Detecta outliers em ensaios quase isotérmicos (ΔT < 5 °C, N ≥ 3) usando:
 * - Z-score modificado por MAD: M_i = 0,6745·|x_i − mediana| / MAD > 3,0
 * - Fallback quando MAD = 0 e N ≥ 4: Z-score clássico > 2,0 (ou desvio > 5%
 *   quando pelo menos N−1 medições são idênticas à mediana).
 */
function detectIsothermalOutliers(values: readonly number[]): number[] {
  const n = values.length;
  if (n < 3) return [];

  const median = computeMedian(values);
  const absDevs = values.map((v) => Math.abs(v - median));
  const mad = computeMedian(absDevs);

  const outliers: number[] = [];

  if (mad > 0) {
    for (let i = 0; i < n; i += 1) {
      const modifiedZ = (0.6745 * absDevs[i]) / mad;
      if (modifiedZ > 3.0) {
        outliers.push(i);
      }
    }
    return outliers;
  }

  // Fallback quando MAD === 0 e N >= 4
  if (n >= 4) {
    const stats = computeDescriptiveStats(values);
    const mean = stats.mean ?? median;
    const std = stats.sampleStdDev ?? 0;
    const identicalToMedianCount = absDevs.filter((d) => d === 0).length;

    if (std > 0) {
      for (let i = 0; i < n; i += 1) {
        const z = Math.abs(values[i] - mean) / std;
        const isolatedSpike =
          identicalToMedianCount >= n - 1 &&
          absDevs[i] > 0 &&
          (Math.abs(median) > 0 ? absDevs[i] / Math.abs(median) > 0.05 : true);
        if (z > 2.0 || isolatedSpike) {
          outliers.push(i);
        }
      }
    }
  }

  return outliers;
}

/**
 * Recomenda o orifício de Copo Ford adequado quando há pontos fora da janela ASTM D1200.
 */
function recommendFordCupOrifice(
  currentOrifice: ConcreteFordCupOrifice,
  belowCount: number,
  aboveCount: number,
  positiveKinematicValues: readonly number[],
): FordCupRecommendation {
  if (belowCount === 0 && aboveCount === 0) return null;

  const currentIdx = FORD_CUP_ORDER.indexOf(currentOrifice);

  if (positiveKinematicValues.length > 0) {
    const meanNu =
      positiveKinematicValues.reduce((a, b) => a + b, 0) /
      positiveKinematicValues.length;

    const cup1MinNu = computeFordCupKinematicCSt(
      '1',
      ASTM_D1200_FORD_CUPS['1'].minTimeS,
    );
    const cup5MaxNu = computeFordCupKinematicCSt(
      '5',
      ASTM_D1200_FORD_CUPS['5'].maxTimeS,
    );

    if (belowCount >= aboveCount && meanNu < cup1MinNu) {
      return 'below_cup_1';
    }
    if (aboveCount > belowCount && meanNu > cup5MaxNu) {
      return 'above_cup_5';
    }

    // Procura o orifício cuja janela normativa [minTimeS, maxTimeS] englobe meanNu
    const candidates =
      belowCount >= aboveCount
        ? FORD_CUP_ORDER.slice(0, currentIdx).reverse()
        : FORD_CUP_ORDER.slice(currentIdx + 1);

    for (const candidate of candidates) {
      const spec = ASTM_D1200_FORD_CUPS[candidate];
      const estimatedTime = meanNu / spec.slope + spec.offsetS;
      if (estimatedTime >= spec.minTimeS && estimatedTime <= spec.maxTimeS) {
        return candidate;
      }
    }
  }

  // Fallback determinístico baseado na direção do desvio
  if (belowCount >= aboveCount) {
    return currentIdx > 0 ? FORD_CUP_ORDER[currentIdx - 1] : 'below_cup_1';
  }
  return currentIdx < FORD_CUP_ORDER.length - 1
    ? FORD_CUP_ORDER[currentIdx + 1]
    : 'above_cup_5';
}

function formatRecommendationText(
  rec: FordCupRecommendation,
  currentOrifice: ConcreteFordCupOrifice,
): string {
  if (rec === null) return '';
  if (rec === 'below_cup_1') {
    return 'Fluido com viscosidade baixa demais até para o Copo Ford nº 1 (ν < 9,8 cSt); recomenda-se viscosímetro capilar (Cannon–Fenske/Ubbelohde) ou rotacional de baixa viscosidade.';
  }
  if (rec === 'above_cup_5') {
    return 'Fluido com viscosidade alta demais até para o Copo Ford nº 5 (ν > 1185,8 cSt); recomenda-se viscosímetro rotacional (ex.: Brookfield / ISO 3219).';
  }
  const spec = ASTM_D1200_FORD_CUPS[rec];
  const direction = Number(rec) < Number(currentOrifice) ? 'menor' : 'maior';
  return `Recomenda-se migrar para um orifício ${direction}: ${spec.label} (Ø ${spec.orificeDiameterMm.toFixed(2).replace('.', ',')} mm; faixa ${spec.minTimeS}–${spec.maxTimeS} s).`;
}

function normalizeInputToRows(
  input: ViscometryInput,
  resolved: ResolvedViscometryParams,
): { rows: ViscometryParsedRow[]; hasPinnedInfo: boolean } {
  if (input.rows && input.rows.length > 0) {
    const hasPinnedInfo = input.rows.some((r) => r.pinned !== null);
    return { rows: [...input.rows], hasPinnedInfo };
  }

  const rawTemp = input.rawTemp ?? [];
  const rawValue = input.rawValue ?? [];
  const count = Math.max(
    rawTemp.length,
    rawValue.length,
    input.rawEffluxTimeS?.length ?? 0,
    input.rawKinematicCSt?.length ?? 0,
    input.rawDynamicCp?.length ?? 0,
  );

  const rows: ViscometryParsedRow[] = [];
  let hasPinnedInfo = false;

  for (let i = 0; i < count; i += 1) {
    const tVal = rawTemp[i];
    const mainVal = rawValue[i];

    const efflux =
      input.rawEffluxTimeS?.[i] ??
      (resolved.inputType === 'efflux_time_s' && Number.isFinite(mainVal)
        ? mainVal
        : null);
    const kin =
      input.rawKinematicCSt?.[i] ??
      (resolved.inputType === 'kinematic_cSt' && Number.isFinite(mainVal)
        ? mainVal
        : null);
    const dyn =
      input.rawDynamicCp?.[i] ??
      (resolved.inputType === 'dynamic_cP' && Number.isFinite(mainVal)
        ? mainVal
        : resolved.inputType === 'dynamic_Pas' && Number.isFinite(mainVal)
          ? mainVal * 1000
          : null);
    const dens = input.rawDensityGCm3?.[i] ?? null;
    const pinned = input.rawPinned?.[i] ?? null;
    if (pinned !== null) hasPinnedInfo = true;

    rows.push({
      tempC: Number.isFinite(tVal) ? tVal : Number.NaN,
      effluxTimeS: efflux !== null && Number.isFinite(efflux) ? efflux : null,
      kinematicCst: kin !== null && Number.isFinite(kin) ? kin : null,
      dynamicCp: dyn !== null && Number.isFinite(dyn) ? dyn : null,
      densityGCm3: dens !== null && Number.isFinite(dens) ? dens : null,
      pinned,
      timestamp: input.rawTimestamps?.[i] ?? null,
      note: input.rawNotes?.[i] ?? null,
    });
  }

  return { rows, hasPinnedInfo };
}

/**
 * Motor matemático e auditoria técnica rigorosa do módulo de Viscosimetria
 * / Copo Ford (ASTM D1200) & Modelo Térmico de Arrhenius.
 */
export function computeViscometry(
  input: ViscometryInput,
  params?: ViscometryParams,
): ViscometryResult {
  const resolved = resolveViscometryParams(params);
  const warnings: AnalysisWarning[] = [];

  const { rows: allRows, hasPinnedInfo } = normalizeInputToRows(input, resolved);
  const totalInputRows = allRows.length;

  let workingRows = allRows;
  let filteredOutPinnedCount = 0;
  if (resolved.onlyPinned && hasPinnedInfo) {
    workingRows = allRows.filter((r) => r.pinned === true);
    filteredOutPinnedCount = totalInputRows - workingRows.length;
  }

  const cupSpec =
    resolved.fordCupOrifice !== 'none'
      ? ASTM_D1200_FORD_CUPS[resolved.fordCupOrifice]
      : null;

  interface RawProcessedPoint {
    originalIndex: number;
    tempC: number;
    tempK: number;
    effluxTimeS: number | null;
    densityGCm3: number;
    kinematicViscosityCSt: number;
    dynamicViscosityCp: number;
    dynamicViscosityPaS: number;
    astmExpectedKinematicCSt: number | null;
    formulaRelativeErrorPct: number | null;
    astmStatus: AstmD1200PointStatus;
    pinned: boolean | null;
    timestamp: string | null;
    note: string | null;
  }

  const processed: RawProcessedPoint[] = [];
  let droppedCount = 0;

  for (let i = 0; i < workingRows.length; i += 1) {
    const row = workingRows[i];
    if (!Number.isFinite(row.tempC)) {
      droppedCount += 1;
      continue;
    }

    const tempC =
      resolved.tempUnit === 'K' ? row.tempC - 273.15 : row.tempC;
    const tempK = tempC + 273.15;
    if (!Number.isFinite(tempK) || tempK <= 0) {
      droppedCount += 1;
      continue;
    }

    const densityGCm3 =
      row.densityGCm3 !== null &&
      Number.isFinite(row.densityGCm3) &&
      row.densityGCm3 > 0
        ? row.densityGCm3
        : resolved.defaultDensityGCm3;

    const effluxTimeS =
      row.effluxTimeS !== null && Number.isFinite(row.effluxTimeS)
        ? row.effluxTimeS
        : null;

    // Status ASTM D1200 e viscosidade esperada pela equação do Copo Ford
    let astmStatus: AstmD1200PointStatus = 'not_applicable';
    let astmExpectedKinematicCSt: number | null = null;

    if (cupSpec && effluxTimeS !== null) {
      if (effluxTimeS <= cupSpec.offsetS) {
        astmStatus = 'unphysical';
        astmExpectedKinematicCSt = computeFordCupKinematicCSt(
          cupSpec.orifice,
          effluxTimeS,
        );
      } else {
        astmExpectedKinematicCSt = computeFordCupKinematicCSt(
          cupSpec.orifice,
          effluxTimeS,
        );
        if (effluxTimeS < cupSpec.minTimeS) {
          astmStatus = 'below_range';
        } else if (effluxTimeS > cupSpec.maxTimeS) {
          astmStatus = 'above_range';
        } else {
          astmStatus = 'ok';
        }
      }
    }

    // Resolve viscosidade cinemática (cSt) e dinâmica (cP) conforme inputType
    let kinematicCSt: number | null = null;
    let dynamicCp: number | null = null;

    if (resolved.inputType === 'efflux_time_s') {
      if (effluxTimeS === null || !cupSpec) {
        droppedCount += 1;
        continue;
      }
      const rawNu = computeFordCupKinematicCSt(cupSpec.orifice, effluxTimeS);
      kinematicCSt = Math.max(0, rawNu);
      dynamicCp = kinematicCSt * densityGCm3;
    } else if (resolved.inputType === 'kinematic_cSt') {
      if (row.kinematicCst !== null && Number.isFinite(row.kinematicCst)) {
        kinematicCSt = row.kinematicCst;
        dynamicCp = kinematicCSt * densityGCm3;
      } else if (row.dynamicCp !== null && Number.isFinite(row.dynamicCp)) {
        dynamicCp = row.dynamicCp;
        kinematicCSt = dynamicCp / densityGCm3;
      } else if (effluxTimeS !== null && cupSpec) {
        kinematicCSt = Math.max(
          0,
          computeFordCupKinematicCSt(cupSpec.orifice, effluxTimeS),
        );
        dynamicCp = kinematicCSt * densityGCm3;
      } else {
        droppedCount += 1;
        continue;
      }
    } else {
      // 'dynamic_cP' ou 'dynamic_Pas' (já convertido em cP em normalizeInputToRows)
      if (row.dynamicCp !== null && Number.isFinite(row.dynamicCp)) {
        dynamicCp = row.dynamicCp;
        kinematicCSt =
          row.kinematicCst !== null && Number.isFinite(row.kinematicCst)
            ? row.kinematicCst
            : dynamicCp / densityGCm3;
      } else if (row.kinematicCst !== null && Number.isFinite(row.kinematicCst)) {
        kinematicCSt = row.kinematicCst;
        dynamicCp = kinematicCSt * densityGCm3;
      } else if (effluxTimeS !== null && cupSpec) {
        kinematicCSt = Math.max(
          0,
          computeFordCupKinematicCSt(cupSpec.orifice, effluxTimeS),
        );
        dynamicCp = kinematicCSt * densityGCm3;
      } else {
        droppedCount += 1;
        continue;
      }
    }

    if (
      kinematicCSt === null ||
      dynamicCp === null ||
      !Number.isFinite(kinematicCSt) ||
      !Number.isFinite(dynamicCp)
    ) {
      droppedCount += 1;
      continue;
    }

    // Conferência cruzada entre valor reportado no CSV e equação ASTM D1200 (apenas para t > t₀)
    let formulaRelativeErrorPct: number | null = null;
    if (
      cupSpec &&
      effluxTimeS !== null &&
      effluxTimeS > cupSpec.offsetS &&
      astmExpectedKinematicCSt !== null &&
      astmExpectedKinematicCSt > 0
    ) {
      const errors: number[] = [];
      if (
        row.kinematicCst !== null &&
        Number.isFinite(row.kinematicCst) &&
        resolved.inputType !== 'efflux_time_s'
      ) {
        errors.push(
          (Math.abs(row.kinematicCst - astmExpectedKinematicCSt) /
            astmExpectedKinematicCSt) *
            100,
        );
      }
      if (
        row.dynamicCp !== null &&
        Number.isFinite(row.dynamicCp) &&
        resolved.inputType !== 'efflux_time_s'
      ) {
        const expectedDynamicCp = astmExpectedKinematicCSt * densityGCm3;
        if (expectedDynamicCp > 0) {
          errors.push(
            (Math.abs(row.dynamicCp - expectedDynamicCp) / expectedDynamicCp) *
              100,
          );
        }
      }
      if (errors.length > 0) {
        formulaRelativeErrorPct = Math.max(...errors);
      }
    }

    processed.push({
      originalIndex: i,
      tempC,
      tempK,
      effluxTimeS,
      densityGCm3,
      kinematicViscosityCSt: kinematicCSt,
      dynamicViscosityCp: dynamicCp,
      dynamicViscosityPaS: dynamicCp / 1000,
      astmExpectedKinematicCSt,
      formulaRelativeErrorPct,
      astmStatus,
      pinned: row.pinned,
      timestamp: row.timestamp,
      note: row.note,
    });
  }

  if (processed.length === 0) {
    throw new Error(
      resolved.onlyPinned && filteredOutPinnedCount > 0
        ? 'Nenhum ponto válido restante após aplicar o filtro "Apenas Fixados".'
        : 'Nenhum ponto válido de viscosimetria encontrado para análise.',
    );
  }

  // Verifica ordenação por temperatura crescente (mantendo estabilidade para temperaturas iguais)
  let wasSorted = false;
  for (let i = 1; i < processed.length; i += 1) {
    if (processed[i].tempC < processed[i - 1].tempC) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    processed.sort((a, b) =>
      a.tempC !== b.tempC
        ? a.tempC - b.tempC
        : a.originalIndex - b.originalIndex,
    );
  }

  const points: ViscometryPoint[] = processed.map((p, idx) => ({
    ...p,
    index: idx,
    isOutlier: false,
  }));

  // Estatísticas descritivas
  const dynamicViscosityStats = toQuantityStats(
    points.map((p) => p.dynamicViscosityCp),
  );
  const kinematicViscosityStats = toQuantityStats(
    points.map((p) => p.kinematicViscosityCSt),
  );
  const temperatureStats = toQuantityStats(points.map((p) => p.tempC));
  const effluxTimeStats = toQuantityStats(points.map((p) => p.effluxTimeS));
  const densityStats = toQuantityStats(points.map((p) => p.densityGCm3));

  const minTempC = temperatureStats.min ?? points[0].tempC;
  const maxTempC = temperatureStats.max ?? points[0].tempC;
  const tempSpanC = maxTempC - minTempC;
  const isNearlyIsothermal = tempSpanC < 5.0;

  // =========================================================================
  // AUDITORIA CRÍTICA ASTM D1200 & QUALIDADE EXPERIMENTAL
  // =========================================================================

  // 1 & 2. Conformidade ASTM D1200 e tempo fisicamente inválido (t ≤ t₀)
  let compliantCount = 0;
  let belowRangeCount = 0;
  let aboveRangeCount = 0;
  let unphysicalCount = 0;
  let totalChecked = 0;

  for (const pt of points) {
    if (pt.astmStatus === 'not_applicable') continue;
    totalChecked += 1;
    if (pt.astmStatus === 'ok') {
      compliantCount += 1;
    } else if (pt.astmStatus === 'unphysical') {
      unphysicalCount += 1;
      belowRangeCount += 1;
    } else if (pt.astmStatus === 'below_range') {
      belowRangeCount += 1;
    } else if (pt.astmStatus === 'above_range') {
      aboveRangeCount += 1;
    }
  }

  const recommendedOrifice: FordCupRecommendation =
    cupSpec && (belowRangeCount > 0 || aboveRangeCount > 0)
      ? recommendFordCupOrifice(
          cupSpec.orifice,
          belowRangeCount,
          aboveRangeCount,
          points
            .map((p) => p.kinematicViscosityCSt)
            .filter((v) => Number.isFinite(v) && v > 0),
        )
      : null;

  const astmCompliance: ViscometryAstmCompliance = {
    orifice: resolved.fordCupOrifice,
    totalChecked,
    compliantCount,
    belowRangeCount,
    aboveRangeCount,
    unphysicalCount,
    isCompliant:
      totalChecked === 0
        ? null
        : belowRangeCount === 0 && aboveRangeCount === 0,
    recommendedOrifice,
  };

  // Diagnóstico 1: VISCOMETRY_UNPHYSICAL_TIME (error)
  if (cupSpec && unphysicalCount > 0) {
    warnings.push({
      level: 'error',
      code: 'VISCOMETRY_UNPHYSICAL_TIME',
      message: `${unphysicalCount} medição(ões) apresentou(aram) tempo de escoamento t ≤ ${cupSpec.offsetS.toFixed(2).replace('.', ',')} s (offset t₀ do ${cupSpec.label}), gerando viscosidade nula/negativa ou regime puramente turbulento.`,
    });
  }

  // Diagnóstico 2: VISCOMETRY_OUT_OF_ASTM_RANGE (error se > 50% fora, warning caso contrário)
  const totalOutOfRange = belowRangeCount + aboveRangeCount;
  if (cupSpec && totalChecked > 0 && totalOutOfRange > 0) {
    const outFraction = totalOutOfRange / totalChecked;
    const parts: string[] = [];
    if (belowRangeCount > 0) {
      parts.push(
        `${belowRangeCount} abaixo de t_min (${cupSpec.minTimeS} s)`,
      );
    }
    if (aboveRangeCount > 0) {
      parts.push(
        `${aboveRangeCount} acima de t_max (${cupSpec.maxTimeS} s)`,
      );
    }
    const recText = formatRecommendationText(
      recommendedOrifice,
      cupSpec.orifice,
    );
    warnings.push({
      level: outFraction > 0.5 ? 'error' : 'warning',
      code: 'VISCOMETRY_OUT_OF_ASTM_RANGE',
      message: `${totalOutOfRange} de ${totalChecked} medição(ões) fora da faixa normativa ASTM D1200 do ${cupSpec.label} [${cupSpec.minTimeS}–${cupSpec.maxTimeS} s]: ${parts.join(' e ')}. ${recText}`.trim(),
    });
  }

  // Diagnóstico 3: VISCOMETRY_FORMULA_MISMATCH (warning)
  const relErrors = points
    .map((p) => p.formulaRelativeErrorPct)
    .filter((e): e is number => e !== null && Number.isFinite(e));

  const maxRelativeErrorPct =
    relErrors.length > 0 ? Math.max(...relErrors) : null;
  const meanRelativeErrorPct =
    relErrors.length > 0
      ? relErrors.reduce((a, b) => a + b, 0) / relErrors.length
      : null;

  const isFormulaConsistent =
    relErrors.length === 0
      ? null
      : (maxRelativeErrorPct ?? 0) <= 5.0 && (meanRelativeErrorPct ?? 0) <= 5.0;

  const formulaConsistency: ViscometryFormulaConsistency = {
    checkedCount: relErrors.length,
    maxRelativeErrorPct,
    meanRelativeErrorPct,
    isConsistent: isFormulaConsistent,
  };

  if (isFormulaConsistent === false && cupSpec) {
    warnings.push({
      level: 'warning',
      code: 'VISCOMETRY_FORMULA_MISMATCH',
      message: `Divergência entre a viscosidade reportada no arquivo e a equação ASTM D1200 do ${cupSpec.label} (${cupSpec.equationText}): erro relativo médio de ${(meanRelativeErrorPct ?? 0).toFixed(1).replace('.', ',')}% e máximo de ${(maxRelativeErrorPct ?? 0).toFixed(1).replace('.', ',')}% (limite 5%). Verifique calibração do app, orifício selecionado ou densidade informada.`,
    });
  }

  // Diagnóstico 4: VISCOMETRY_LOW_REPLICATES (warning)
  if (points.length < 3) {
    warnings.push({
      level: 'warning',
      code: 'VISCOMETRY_LOW_REPLICATES',
      message: `Apenas ${points.length} medição(ões) válida(s) encontrada(s). A ASTM D1200 recomenda no mínimo 3 medições replicadas para confiabilidade estatística.`,
    });
  }

  // Diagnóstico 5: VISCOMETRY_TEMP_DRIFT_REPLICATES (warning)
  if (tempSpanC > 0.5 && tempSpanC < 5.0) {
    warnings.push({
      level: 'warning',
      code: 'VISCOMETRY_TEMP_DRIFT_REPLICATES',
      message: `Deriva térmica de ΔT = ${tempSpanC.toFixed(2).replace('.', ',')} °C entre replicatas (${minTempC.toFixed(1).replace('.', ',')} a ${maxTempC.toFixed(1).replace('.', ',')} °C): acima da tolerância isotérmica (±0,25 °C), porém estreita demais (< 5 °C) para ajuste de Arrhenius.`,
    });
  }

  // Diagnóstico 6: VISCOMETRY_HIGH_CV (error se CV > 5%, warning se 3% < CV ≤ 5%)
  if (
    isNearlyIsothermal &&
    points.length >= 2 &&
    dynamicViscosityStats.cvPct !== null &&
    dynamicViscosityStats.cvPct > 3.0
  ) {
    const cv = dynamicViscosityStats.cvPct;
    warnings.push({
      level: cv > 5.0 ? 'error' : 'warning',
      code: 'VISCOMETRY_HIGH_CV',
      message: `Coeficiente de variação elevado em ensaio quase isotérmico (CV = ${cv.toFixed(2).replace('.', ',')}%): acima da repetibilidade esperada na ASTM D1200. Verifique presença de bolhas, limpeza do orifício, nível de enchimento ou disparo do sensor óptico.`,
    });
  }

  // Diagnóstico 7: VISCOMETRY_OUTLIER_DETECTED (warning)
  let outlierIndices: number[] = [];
  if (isNearlyIsothermal && points.length >= 3) {
    outlierIndices = detectIsothermalOutliers(
      points.map((p) => p.dynamicViscosityCp),
    );
    for (const idx of outlierIndices) {
      points[idx].isOutlier = true;
    }
    if (outlierIndices.length > 0) {
      const labels = outlierIndices
        .map(
          (idx) =>
            `#${idx + 1} (${points[idx].dynamicViscosityCp.toFixed(2).replace('.', ',')} cP a ${points[idx].tempC.toFixed(1).replace('.', ',')} °C)`,
        )
        .join(', ');
      warnings.push({
        level: 'warning',
        code: 'VISCOMETRY_OUTLIER_DETECTED',
        message: `Ponto(s) discrepante(s) detectado(s) entre replicatas isotérmicas: ${labels}. Avalie a repetição ou exclusão desta(s) medição(ões) que distorcem a média.`,
      });
    }
  }

  // =========================================================================
  // MODELO TÉRMICO DE ARRHENIUS: η(T) = η₀ · exp(E_a / (R · T))
  // =========================================================================
  let arrhenius: ViscometryArrheniusFit | null = null;
  let arrheniusValid = false;

  if (points.length >= 3 && tempSpanC >= 5.0) {
    const invT: number[] = [];
    const lnEta: number[] = [];
    const validTempsC: number[] = [];
    const validEtasCp: number[] = [];

    for (const pt of points) {
      if (pt.tempK > 0 && pt.dynamicViscosityCp > 0) {
        invT.push(1 / pt.tempK);
        lnEta.push(Math.log(pt.dynamicViscosityCp));
        validTempsC.push(pt.tempC);
        validEtasCp.push(pt.dynamicViscosityCp);
      }
    }

    if (invT.length >= 3) {
      try {
        const reg = linearRegression(invT, lnEta);
        const activationEnergyKjMol = (reg.slope * GAS_CONSTANT_R) / 1000;
        const activationEnergyStdErrKjMol =
          (reg.slopeStandardError * GAS_CONSTANT_R) / 1000;
        const preExponentialEta0Cp = Math.exp(reg.intercept);
        const preExponentialEta0PaS = preExponentialEta0Cp / 1000;

        const refTempK = resolved.referenceTempC + 273.15;
        const etaAtRefTempCp =
          refTempK > 0
            ? Math.exp(reg.intercept + reg.slope / refTempK)
            : Number.NaN;
        const etaAtRefTempPaS = etaAtRefTempCp / 1000;

        let ssCp = 0;
        const fitLnViscosityCp: number[] = [];
        for (let i = 0; i < invT.length; i += 1) {
          const predLn = reg.intercept + reg.slope * invT[i];
          fitLnViscosityCp.push(predLn);
          const predCp = Math.exp(predLn);
          const diff = validEtasCp[i] - predCp;
          ssCp += diff * diff;
        }
        const rmseCp = Math.sqrt(ssCp / invT.length);

        const allFinite =
          Number.isFinite(activationEnergyKjMol) &&
          Number.isFinite(activationEnergyStdErrKjMol) &&
          Number.isFinite(preExponentialEta0Cp) &&
          Number.isFinite(etaAtRefTempCp) &&
          Number.isFinite(reg.r2) &&
          Number.isFinite(rmseCp) &&
          preExponentialEta0Cp > 0 &&
          etaAtRefTempCp > 0;

        if (allFinite && activationEnergyKjMol > 0) {
          const isExtrapolation =
            resolved.referenceTempC < minTempC - 5.0 ||
            resolved.referenceTempC > maxTempC + 5.0;

          // Grade suave para plotagem de η(T)
          const curveSteps = 60;
          const curveMinC = Math.min(minTempC, resolved.referenceTempC);
          const curveMaxC = Math.max(maxTempC, resolved.referenceTempC);
          const curveTempC: number[] = [];
          const curveViscosityCp: number[] = [];
          for (let s = 0; s <= curveSteps; s += 1) {
            const tC =
              curveMinC + ((curveMaxC - curveMinC) * s) / curveSteps;
            const tK = tC + 273.15;
            if (tK > 0) {
              const pred = Math.exp(reg.intercept + reg.slope / tK);
              if (Number.isFinite(pred)) {
                curveTempC.push(tC);
                curveViscosityCp.push(pred);
              }
            }
          }

          arrhenius = {
            activationEnergyKjMol,
            activationEnergyStdErrKjMol,
            preExponentialEta0Cp,
            preExponentialEta0PaS,
            r2: reg.r2,
            rmseCp,
            referenceTempC: resolved.referenceTempC,
            etaAtRefTempCp,
            etaAtRefTempPaS,
            isExtrapolation,
            invTemp1000K: invT.map((x) => x * 1000),
            lnViscosityCp: lnEta,
            fitLnViscosityCp,
            curveTempC,
            curveViscosityCp,
          };
          arrheniusValid = true;

          // Diagnóstico 8: VISCOMETRY_ARRHENIUS_LOW_R2 (warning)
          if (reg.r2 < 0.98) {
            warnings.push({
              level: 'warning',
              code: 'VISCOMETRY_ARRHENIUS_LOW_R2',
              message: `Ajuste de Arrhenius com baixa linearidade (R² = ${reg.r2.toFixed(4).replace('.', ',')} < 0,98). Possível comportamento não-Arrhenius (fluido não-Newtoniano/WLF, evaporação de solvente ou transição térmica).`,
            });
          }

          // Diagnóstico 9: VISCOMETRY_ARRHENIUS_EXTRAPOLATION (warning)
          if (isExtrapolation) {
            warnings.push({
              level: 'warning',
              code: 'VISCOMETRY_ARRHENIUS_EXTRAPOLATION',
              message: `A temperatura de referência T_ref = ${resolved.referenceTempC.toFixed(1).replace('.', ',')} °C está fora da faixa experimental medida [${minTempC.toFixed(1).replace('.', ',')}–${maxTempC.toFixed(1).replace('.', ',')} °C] por mais de 5 °C; o valor η(T_ref) é uma extrapolação.`,
            });
          }
        } else {
          // Diagnóstico 8: E_a <= 0 ou não finito
          warnings.push({
            level: 'warning',
            code: 'VISCOMETRY_ARRHENIUS_LOW_R2',
            message: `Ajuste de Arrhenius fisicamente inválido (E_a = ${Number.isFinite(activationEnergyKjMol) ? activationEnergyKjMol.toFixed(2).replace('.', ',') : 'NaN'} kJ/mol ≤ 0). Possível comportamento não-Arrhenius, evaporação de solvente ou erro de medição térmica.`,
          });
        }
      } catch {
        warnings.push({
          level: 'warning',
          code: 'VISCOMETRY_ARRHENIUS_LOW_R2',
          message:
            'Não foi possível ajustar o modelo de Arrhenius nos pontos fornecidos devido à degenerescência numérica.',
        });
      }
    }
  }

  // =========================================================================
  // VEREDITO CONSOLIDADO
  // =========================================================================
  const errorWarnings = warnings.filter((w) => w.level === 'error');
  const warnWarnings = warnings.filter((w) => w.level === 'warning');

  let verdict: ViscometryVerdict;
  if (errorWarnings.length > 0) {
    verdict = 'critico';
  } else if (warnWarnings.length > 0) {
    verdict = 'atencao';
  } else {
    verdict = 'conforme';
  }

  const verdictReasons =
    verdict === 'conforme'
      ? [
          'Todas as medições atendem aos critérios normativos ASTM D1200 e de qualidade experimental.',
        ]
      : [...errorWarnings, ...warnWarnings].map((w) => w.message);

  return {
    points,
    verdict,
    verdictReasons,
    outlierIndices,
    astmCompliance,
    formulaConsistency,
    dynamicViscosityStats,
    kinematicViscosityStats,
    temperatureStats,
    effluxTimeStats,
    densityStats,
    meanViscosityCp: dynamicViscosityStats.mean ?? 0,
    stdViscosityCp: dynamicViscosityStats.std,
    cvViscosityPct: dynamicViscosityStats.cvPct,
    minViscosityCp: dynamicViscosityStats.min ?? 0,
    maxViscosityCp: dynamicViscosityStats.max ?? 0,
    meanKinematicCSt: kinematicViscosityStats.mean ?? 0,
    meanTempC: temperatureStats.mean ?? minTempC,
    stdTempC: temperatureStats.std,
    minTempC,
    maxTempC,
    tempSpanC,
    meanEffluxTimeS: effluxTimeStats.mean,
    stdEffluxTimeS: effluxTimeStats.std,
    meanDensityGCm3: densityStats.mean ?? resolved.defaultDensityGCm3,
    isNearlyIsothermal,
    arrheniusValid,
    arrhenius,
    resolvedParams: resolved,
    pointCount: points.length,
    totalInputRows,
    filteredOutPinnedCount,
    droppedCount,
    wasSorted,
    warnings,
  };
}
