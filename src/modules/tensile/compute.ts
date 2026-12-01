import {
  findLineCurveIntersection,
  linearRegression,
  savitzkyGolay,
  trapezoidalIntegral,
} from '../../core/math/index.ts';
import type {
  AnalysisWarning,
  LinearFitResult,
  SeriesData,
} from '../../core/types/index.ts';
import {
  computeCrossSectionAreaMm2,
  toMillimeters,
  toMPa,
  toNewtons,
  toStrainRatio,
  validateGaugeLengthMm,
  validatePositiveFinite,
} from '../../core/units/index.ts';
import type {
  HollomonFitResult,
  TensileInput,
  TensileParams,
  TensileResult,
} from './schema.ts';

function validateInputVectors(
  rawX: readonly number[],
  rawY: readonly number[],
): void {
  if (rawX.length !== rawY.length) {
    throw new Error(
      'Os vetores de entrada rawX e rawY devem ter o mesmo comprimento.',
    );
  }
  if (rawX.length < 3) {
    throw new Error(
      `São necessários pelo menos 3 pontos para análise de tração (recebidos: ${rawX.length}).`,
    );
  }
  for (let i = 0; i < rawX.length; i += 1) {
    if (!Number.isFinite(rawX[i]) || !Number.isFinite(rawY[i])) {
      throw new Error(
        `Os vetores de entrada contêm valor não finito na posição ${i}.`,
      );
    }
  }
}

function convertInputToEngineering(input: TensileInput): {
  strain: number[];
  stress: number[];
} {
  validateInputVectors(input.rawX, input.rawY);

  if (input.inputMode === 'force-displacement') {
    const areaMm2 = computeCrossSectionAreaMm2(input.specimen.geometry);
    const gaugeLengthMm = validateGaugeLengthMm(
      input.specimen.gaugeLength,
      input.specimen.gaugeLengthUnit,
    );

    const strain = input.rawX.map(
      (disp) => toMillimeters(disp, input.xUnit) / gaugeLengthMm,
    );
    const stress = input.rawY.map(
      (force) => toNewtons(force, input.yUnit) / areaMm2,
    );
    return { strain, stress };
  }

  const strain = input.rawX.map((eps) => toStrainRatio(eps, input.xUnit));
  const stress = input.rawY.map((sigma) => toMPa(sigma, input.yUnit));
  return { strain, stress };
}

function findPeakStressIndex(stress: readonly number[]): number {
  let maxIdx = 0;
  let maxVal = stress[0];
  for (let i = 1; i < stress.length; i += 1) {
    if (stress[i] > maxVal) {
      maxVal = stress[i];
      maxIdx = i;
    }
  }
  return maxIdx;
}

/**
 * Estima automaticamente uma janela linear conservadora na porção elástica pré-UTS,
 * evitando tanto acomodação inicial (*toe region*) quanto escoamento plástico.
 */
function estimateElasticRange(
  strain: readonly number[],
  stress: readonly number[],
): [number, number] {
  const utsIdx = findPeakStressIndex(stress);
  const utsStress = stress[utsIdx];
  const searchEnd = Math.max(2, utsIdx);

  const collectBand = (minFraction: number, maxFraction: number): number[] => {
    const indices: number[] = [];
    for (let i = 0; i <= searchEnd; i += 1) {
      if (
        stress[i] >= utsStress * minFraction &&
        stress[i] <= utsStress * maxFraction
      ) {
        indices.push(i);
      }
    }
    return indices;
  };

  let band = collectBand(0.05, 0.7);
  if (band.length < 3) {
    band = collectBand(0, 0.8);
  }
  if (band.length < 3) {
    band = Array.from(
      { length: Math.min(3, strain.length) },
      (_, idx) => idx,
    );
  }

  if (band.length <= 3) {
    return [strain[band[0]], strain[band[band.length - 1]]];
  }

  const winLen = Math.max(
    3,
    Math.min(20, Math.floor(band.length * 0.35)),
  );

  interface WindowFit {
    range: [number, number];
    slope: number;
    r2: number;
  }

  const candidates: WindowFit[] = [];
  for (let start = 0; start <= band.length - winLen; start += 1) {
    const subX: number[] = [];
    const subY: number[] = [];
    for (let k = start; k < start + winLen; k += 1) {
      const idx = band[k];
      subX.push(strain[idx]);
      subY.push(stress[idx]);
    }
    try {
      const fit = linearRegression(subX, subY);
      if (fit.slope > 0) {
        candidates.push({
          range: fit.range,
          slope: fit.slope,
          r2: fit.r2,
        });
      }
    } catch {
      // Ignora sub-janelas com variância nula em x
    }
  }

  if (candidates.length === 0) {
    return [strain[band[0]], strain[band[band.length - 1]]];
  }

  const pickBest = (pool: readonly WindowFit[]): WindowFit => {
    let best = pool[0];
    for (let i = 1; i < pool.length; i += 1) {
      if (pool[i].slope > best.slope) {
        best = pool[i];
      }
    }
    return best;
  };

  const ultraLinear = candidates.filter((c) => c.r2 >= 0.999);
  if (ultraLinear.length > 0) {
    return pickBest(ultraLinear).range;
  }

  const linear = candidates.filter((c) => c.r2 >= 0.99);
  if (linear.length > 0) {
    return pickBest(linear).range;
  }

  let fallbackBest = candidates[0];
  let fallbackScore = -Infinity;
  for (const candidate of candidates) {
    const score = candidate.slope * Math.pow(Math.max(0, candidate.r2), 4);
    if (score > fallbackScore) {
      fallbackScore = score;
      fallbackBest = candidate;
    }
  }
  return fallbackBest.range;
}

/**
 * Calcula a área sob a curva processada considerando apenas o domínio $\varepsilon \ge 0$,
 * interpolando o valor de tensão em $\varepsilon = 0$ caso haja pontos negativos após correção de *toe*.
 */
function computeToughnessFromZeroStrain(
  strain: readonly number[],
  stress: readonly number[],
): number {
  const tx: number[] = [];
  const ty: number[] = [];

  for (let i = 0; i < strain.length; i += 1) {
    const x = strain[i];
    const y = stress[i];
    if (x < 0) {
      continue;
    }
    if (tx.length === 0 && i > 0 && strain[i - 1] < 0) {
      const xPrev = strain[i - 1];
      const yPrev = stress[i - 1];
      const t = (0 - xPrev) / (x - xPrev);
      tx.push(0);
      ty.push(yPrev + t * (y - yPrev));
    }
    tx.push(x);
    ty.push(y);
  }

  return trapezoidalIntegral(tx, ty);
}

/**
 * Executa a análise completa de um Ensaio de Tração uniaxial a partir de
 * dados brutos e parâmetros de processamento.
 */
export function computeTensile(
  input: TensileInput,
  params: TensileParams,
): TensileResult {
  validatePositiveFinite(
    params.yieldOffset,
    'Offset para tensão de escoamento',
  );
  if (
    !Number.isFinite(params.postFractureDropPercent) ||
    params.postFractureDropPercent <= 0 ||
    params.postFractureDropPercent > 100
  ) {
    throw new Error(
      'O percentual de queda para recorte pós-fratura deve estar entre 0 e 100%.',
    );
  }

  const warnings: AnalysisWarning[] = [];
  const { strain: rawStrain, stress: rawStress } =
    convertInputToEngineering(input);

  const rawSeries: SeriesData = {
    name: input.sampleName ? `${input.sampleName} (Bruta)` : 'Curva Bruta',
    x: [...rawStrain],
    y: [...rawStress],
    xLabel: 'Deformação de Engenharia',
    yLabel: 'Tensão de Engenharia',
    xUnit: 'mm/mm',
    yUnit: 'MPa',
  };

  let processedStrain = [...rawStrain];
  let processedStress = params.smoothing.enabled
    ? savitzkyGolay(
        rawStress,
        params.smoothing.windowSize,
        params.smoothing.polyOrder,
      )
    : [...rawStress];

  let selectedRange: [number, number];
  if (params.elasticRange !== null) {
    selectedRange = params.elasticRange;
  } else {
    selectedRange = estimateElasticRange(processedStrain, processedStress);
    warnings.push({
      level: 'info',
      code: 'ELASTIC_RANGE_AUTO_ESTIMATED',
      message: `Intervalo elástico estimado automaticamente entre ${selectedRange[0].toFixed(6)} e ${selectedRange[1].toFixed(6)} mm/mm; recomenda-se conferência pelo pesquisador.`,
    });
  }

  let elasticFit: LinearFitResult = linearRegression(
    processedStrain,
    processedStress,
    selectedRange,
  );

  if (elasticFit.slope <= 0) {
    throw new Error(
      'A inclinação ajustada no intervalo elástico não é positiva; revise o intervalo selecionado.',
    );
  }

  let toeShiftStrain = 0;
  if (params.toeCorrection) {
    toeShiftStrain = -elasticFit.intercept / elasticFit.slope;
    processedStrain = processedStrain.map((eps) => eps - toeShiftStrain);
    elasticFit = linearRegression(processedStrain, processedStress, [
      elasticFit.range[0] - toeShiftStrain,
      elasticFit.range[1] - toeShiftStrain,
    ]);
    warnings.push({
      level: 'info',
      code: 'TOE_CORRECTION_APPLIED',
      message: `Correção de região de acomodação (toe region) aplicada com deslocamento de deformação ε₀ = ${toeShiftStrain.toFixed(6)} mm/mm.`,
    });
  }

  if (params.smoothing.enabled) {
    const sgWindow = params.smoothing.windowSize;
    const elasticPointCount = elasticFit.pointCount;
    if (
      sgWindow >= elasticPointCount ||
      (sgWindow > 7 && sgWindow > elasticPointCount * 0.6)
    ) {
      warnings.push({
        level: 'warning',
        code: 'SG_WINDOW_TOO_WIDE_FOR_ELASTIC_RANGE',
        message: `A janela do filtro Savitzky-Golay (${sgWindow} pontos) é larga para o trecho elástico (${elasticPointCount} pontos) e pode distorcer o módulo E perto do escoamento. Considere reduzir para 5 ou 7 pontos.`,
      });
    }
  }

  const utsIdx = findPeakStressIndex(processedStress);
  const utsMPa = processedStress[utsIdx];

  // 2. Recorte automático da cauda pós-fratura (opcional)
  let trimmedPostFracturePoints = 0;
  if (params.trimPostFracture) {
    const threshold = utsMPa * (1 - params.postFractureDropPercent / 100);
    for (let i = utsIdx + 1; i < processedStress.length; i += 1) {
      if (processedStress[i] < threshold) {
        trimmedPostFracturePoints = processedStress.length - i;
        processedStrain = processedStrain.slice(0, i);
        processedStress = processedStress.slice(0, i);
        warnings.push({
          level: 'info',
          code: 'POST_FRACTURE_TRIMMED',
          message: `Recorte pós-fratura aplicado: ${trimmedPostFracturePoints} pontos descartados após queda de tensão superior a ${params.postFractureDropPercent.toFixed(1).replace('.', ',')}% em relação ao UTS.`,
        });
        break;
      }
    }
  }

  const processedSeries: SeriesData = {
    name: input.sampleName ?? 'Curva Processada',
    x: processedStrain,
    y: processedStress,
    xLabel: 'Deformação de Engenharia',
    yLabel: 'Tensão de Engenharia',
    xUnit: 'mm/mm',
    yUnit: 'MPa',
  };

  const youngsModulusMPa = elasticFit.slope;
  const youngsModulusGPa = youngsModulusMPa / 1000;
  const youngsModulusStdErrorGPa = elasticFit.slopeStandardError / 1000;

  const uniformStrain = processedStrain[utsIdx];

  const lastIdx = processedStrain.length - 1;
  const fractureStrain = processedStrain[lastIdx];
  const fractureStressMPa = processedStress[lastIdx];

  const offsetSlope = elasticFit.slope;
  const offsetIntercept =
    elasticFit.intercept - elasticFit.slope * params.yieldOffset;

  const intersection = findLineCurveIntersection(
    processedStrain,
    processedStress,
    offsetSlope,
    offsetIntercept,
    elasticFit.range[0],
  );

  let yieldStrengthMPa: number | null = null;
  let yieldStrain: number | null = null;

  if (intersection !== null) {
    yieldStrain = intersection.x;
    yieldStrengthMPa = intersection.y;
  } else {
    warnings.push({
      level: 'warning',
      code: 'YIELD_OFFSET_NOT_FOUND',
      message: `A curva não interceptou a reta auxiliar de escoamento (offset = ${(params.yieldOffset * 100).toFixed(2)}%); comportamento compatível com fratura frágil ou ensaio interrompido.`,
    });
  }

  const startX = -offsetIntercept / offsetSlope;
  const maxStrain = processedStrain[lastIdx];
  const fallbackEndX = Math.max(
    startX,
    Math.min(maxStrain, (utsMPa - offsetIntercept) / offsetSlope),
  );
  const endX = intersection !== null ? intersection.x : fallbackEndX;

  const toughnessMJm3 = computeToughnessFromZeroStrain(
    processedStrain,
    processedStress,
  );

  // 3. Módulo de Resiliência (U_r = sigma_y^2 / (2E))
  const resilienceMJm3 =
    yieldStrengthMPa !== null && youngsModulusMPa > 0
      ? (yieldStrengthMPa * yieldStrengthMPa) / (2 * youngsModulusMPa)
      : null;

  // 4. Curva Tensão–Deformação Verdadeira até o início da estricção (UTS)
  const trueStrain: number[] = [];
  const trueStress: number[] = [];
  for (let i = 0; i <= utsIdx; i += 1) {
    const eps = processedStrain[i];
    const sigma = processedStress[i];
    if (eps >= 0 && 1 + eps > 0) {
      trueStrain.push(Math.log(1 + eps));
      trueStress.push(sigma * (1 + eps));
    }
  }

  const trueSeries: SeriesData = {
    name: input.sampleName
      ? `${input.sampleName} (Verdadeira)`
      : 'Curva Verdadeira',
    x: trueStrain,
    y: trueStress,
    xLabel: 'Deformação Verdadeira',
    yLabel: 'Tensão Verdadeira',
    xUnit: 'mm/mm',
    yUnit: 'MPa',
  };

  const trueUtsMPa =
    trueStress.length > 0 ? trueStress[trueStress.length - 1] : 0;
  const trueUniformStrain =
    trueStrain.length > 0 ? trueStrain[trueStrain.length - 1] : 0;

  if (utsIdx < processedStrain.length - 1) {
    warnings.push({
      level: 'info',
      code: 'TRUE_CURVE_TRUNCATED_AT_UTS',
      message:
        'A curva tensão–deformação verdadeira foi encerrada no início da estricção (σ_UTS), ponto a partir do qual a hipótese de volume constante e seção transversal uniforme deixa de ser válida.',
    });
  }

  // 5. Ajuste de Encruamento de Hollomon (sigma_v = K * eps_v^n, ASTM E646)
  let hollomonFit: HollomonFitResult | null = null;
  let hollomonBounds: [number, number] | null = null;

  if (params.hollomonRange !== null) {
    const [r0, r1] = params.hollomonRange;
    if (!Number.isFinite(r0) || !Number.isFinite(r1)) {
      throw new Error(
        'O intervalo manual de Hollomon deve conter limites numéricos finitos.',
      );
    }
    hollomonBounds = [Math.min(r0, r1), Math.max(r0, r1)];
  } else if (yieldStrain === null) {
    warnings.push({
      level: 'info',
      code: 'HOLLOMON_UNAVAILABLE_BRITTLE',
      message:
        'O modelo de encruamento de Hollomon requer uma região plástica uniforme definida após o escoamento; ajuste indisponível para comportamento frágil.',
    });
  } else {
    const yieldTrueStrain = Math.log(1 + yieldStrain);
    hollomonBounds = [yieldTrueStrain, trueUniformStrain];
  }

  if (hollomonBounds !== null) {
    const [minTrueStrain, maxTrueStrain] = hollomonBounds;
    const validEpsV: number[] = [];
    const validSigmaV: number[] = [];

    for (let i = 0; i < trueStrain.length; i += 1) {
      const ev = trueStrain[i];
      const sv = trueStress[i];
      if (
        ev >= minTrueStrain &&
        ev <= maxTrueStrain &&
        ev > 0 &&
        sv > 0
      ) {
        validEpsV.push(ev);
        validSigmaV.push(sv);
      }
    }

    if (validEpsV.length < 3) {
      warnings.push({
        level: 'warning',
        code: 'HOLLOMON_INSUFFICIENT_POINTS',
        message: `Pontos insuficientes na região plástica uniforme para o ajuste de Hollomon (encontrados: ${validEpsV.length}, mínimo: 3).`,
      });
    } else {
      const lnX = validEpsV.map(Math.log);
      const lnY = validSigmaV.map(Math.log);
      try {
        const logFit = linearRegression(lnX, lnY);
        const n = logFit.slope;
        const nStandardError = logFit.slopeStandardError;
        const lnK = logFit.intercept;
        const kMPa = Math.exp(lnK);
        const domainMin = Math.min(...validEpsV);
        const domainMax = Math.max(...validEpsV);
        const trueStrainRange: [number, number] = [domainMin, domainMax];

        const sampleCount = 60;
        const predX: number[] = [];
        const predY: number[] = [];
        for (let k = 0; k < sampleCount; k += 1) {
          const ev =
            domainMin +
            ((domainMax - domainMin) * k) / (sampleCount - 1);
          predX.push(ev);
          predY.push(kMPa * Math.pow(ev, n));
        }

        hollomonFit = {
          kMPa,
          n,
          nStandardError,
          lnK,
          r2: logFit.r2,
          rmseLog: logFit.rmse,
          pointCount: logFit.pointCount,
          trueStrainRange,
          logFit,
          predictedTrueCurve: { x: predX, y: predY },
        };
      } catch {
        warnings.push({
          level: 'warning',
          code: 'HOLLOMON_INSUFFICIENT_POINTS',
          message:
            'Variância insuficiente em deformação verdadeira no intervalo selecionado para o ajuste de Hollomon.',
        });
      }
    }
  }

  return {
    rawSeries,
    processedSeries,
    elasticFit,
    youngsModulusMPa,
    youngsModulusGPa,
    youngsModulusStdErrorGPa,
    toeShiftStrain,
    yieldStrengthMPa,
    yieldStrain,
    offsetLine: {
      slope: offsetSlope,
      intercept: offsetIntercept,
      startX,
      endX,
    },
    utsMPa,
    uniformStrain,
    fractureStressMPa,
    fractureStrain,
    toughnessMJm3,
    trimmedPostFracturePoints,
    resilienceMJm3,
    trueSeries,
    trueUtsMPa,
    trueUniformStrain,
    hollomonFit,
    warnings,
  };
}
