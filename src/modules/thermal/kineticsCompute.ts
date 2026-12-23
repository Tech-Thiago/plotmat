import { linearRegression } from '../../core/math/index.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultAvramiParams,
  defaultIsoconversionalParams,
  defaultKissingerParams,
  GAS_CONSTANT_R,
  KELVIN_OFFSET,
  type AvramiCurvePoint,
  type AvramiInput,
  type AvramiParams,
  type AvramiResult,
  type IsoconversionalAlphaResult,
  type IsoconversionalCurveProcessed,
  type IsoconversionalInput,
  type IsoconversionalLinePoint,
  type IsoconversionalParams,
  type IsoconversionalResult,
  type KineticsTempUnit,
  type KissingerInput,
  type KissingerParams,
  type KissingerPlotPoint,
  type KissingerResult,
  type ResolvedAvramiParams,
  type ResolvedIsoconversionalParams,
  type ResolvedKissingerParams,
} from './kineticsSchema.ts';

function toKelvin(temp: number, unit: KineticsTempUnit): number {
  return unit === 'K' ? temp : temp + KELVIN_OFFSET;
}

function toCelsius(tempK: number): number {
  return tempK - KELVIN_OFFSET;
}

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function meanAndSampleStd(values: readonly number[]): {
  mean: number;
  std: number;
} {
  const n = values.length;
  if (n === 0) return { mean: 0, std: 0 };
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    sum += values[i];
  }
  const mean = sum / n;
  if (n < 2) return { mean, std: 0 };
  let ss = 0;
  for (let i = 0; i < n; i += 1) {
    const d = values[i] - mean;
    ss += d * d;
  }
  return { mean, std: Math.sqrt(ss / (n - 1)) };
}

/**
 * Interpolação linear de `x(targetY)` em um par `(x, y)` com `y` monótono não-decrescente.
 */
function interpolateXAtY(
  x: readonly number[],
  y: readonly number[],
  targetY: number,
): number | null {
  const n = x.length;
  if (n < 2) return null;

  for (let i = 0; i < n - 1; i += 1) {
    const y0 = y[i];
    const y1 = y[i + 1];
    if (y0 <= targetY && targetY <= y1) {
      const dy = y1 - y0;
      if (dy === 0) {
        return x[i];
      }
      const frac = (targetY - y0) / dy;
      return x[i] + frac * (x[i + 1] - x[i]);
    }
  }
  return null;
}

// ============================================================================
// MODO 1 — KISSINGER (ASTM E698)
// ============================================================================

/**
 * Calcula a energia de ativação aparente $E_a$ e o fator pré-exponencial $A$
 * pelo método de Kissinger (ASTM E698):
 * $\ln(\beta / T_p^2) = \ln(AR / E_a) - (E_a / R) \cdot (1 / T_p)$.
 */
export function computeKissinger(
  input: KissingerInput,
  params?: KissingerParams,
): KissingerResult {
  const resolvedParams: ResolvedKissingerParams = {
    tempUnit: params?.tempUnit ?? defaultKissingerParams.tempUnit,
    betaUnit: params?.betaUnit ?? defaultKissingerParams.betaUnit,
  };

  const warnings: AnalysisWarning[] = [];

  const validRaw = input.points
    .map((pt, idx) => ({
      originalIndex: idx,
      label: pt.label,
      beta: pt.beta,
      tpK: toKelvin(pt.tp, resolvedParams.tempUnit),
    }))
    .filter(
      (pt) =>
        Number.isFinite(pt.beta) &&
        pt.beta > 0 &&
        Number.isFinite(pt.tpK) &&
        pt.tpK > 0,
    );

  if (validRaw.length < 3) {
    throw new Error(
      `O método de Kissinger (ASTM E698) exige pelo menos 3 pares válidos com β > 0 e Tp > 0 K (encontrados: ${validRaw.length}).`,
    );
  }

  // Verificar taxas distintas
  const distinctBetas = new Set(validRaw.map((p) => Number(p.beta.toPrecision(8))));
  if (distinctBetas.size < 3) {
    throw new Error(
      `O método de Kissinger exige pelo menos 3 taxas de aquecimento β distintas (encontradas: ${distinctBetas.size}).`,
    );
  }

  // Ordenar por taxa de aquecimento crescente
  validRaw.sort((a, b) => a.beta - b.beta);

  const xs = validRaw.map((p) => 1 / p.tpK);
  const ys = validRaw.map((p) => Math.log(p.beta / (p.tpK * p.tpK)));

  const fit = linearRegression(xs, ys);

  const eaJMol = -fit.slope * GAS_CONSTANT_R;
  const eaKjMol = eaJMol / 1000;
  const eaStdErrKjMol = (fit.slopeStandardError * GAS_CONSTANT_R) / 1000;

  let preExpA = NaN;
  let lnA = NaN;
  if (fit.slope < 0) {
    // intercept = ln(A * R / Ea) = ln(A / (-slope)) => A = exp(intercept) * (-slope)
    lnA = fit.intercept + Math.log(-fit.slope);
    preExpA = Math.exp(lnA);
  }

  const betaMin = validRaw[0].beta;
  const betaMax = validRaw[validRaw.length - 1].beta;
  const betaRatio = betaMax / betaMin;

  if (betaRatio < 2) {
    warnings.push({
      code: 'KISSINGER_NARROW_BETA_RANGE',
      level: 'warning',
      message: `Faixa estreita de taxas de aquecimento (β_máx/β_mín = ${betaRatio.toFixed(2)} < 2). A norma ASTM E698 recomenda cobrir pelo menos uma razão de 2× a 10× entre as taxas.`,
    });
  }

  if (eaKjMol <= 0) {
    warnings.push({
      code: 'KISSINGER_NON_POSITIVE_EA',
      level: 'warning',
      message: `Energia de ativação não positiva (Ea = ${eaKjMol.toFixed(2)} kJ/mol). Verifique se Tp aumenta com β e se a unidade de temperatura está correta.`,
    });
  }

  if (fit.r2 < 0.98) {
    warnings.push({
      code: 'KISSINGER_LOW_R2',
      level: 'warning',
      message: `Coeficiente de determinação baixo (R² = ${fit.r2.toFixed(4)} < 0,98). O desvio da linearidade pode indicar cinética multietapa ou erro na leitura de Tp.`,
    });
  }

  const points: KissingerPlotPoint[] = validRaw.map((p, i) => {
    const invTp = xs[i];
    const yObs = ys[i];
    const yFit = fit.slope * invTp + fit.intercept;
    return {
      index: i,
      label: p.label,
      beta: p.beta,
      tpC: toCelsius(p.tpK),
      tpK: p.tpK,
      invTp,
      invTp1000: invTp * 1000,
      lnBetaOverTp2: yObs,
      yFitted: yFit,
      residual: yObs - yFit,
    };
  });

  // Reta ajustada ordenada por 1000/Tp crescente
  const sortedByInvT = [...points].sort((a, b) => a.invTp1000 - b.invTp1000);
  const xMinInv = sortedByInvT[0].invTp;
  const xMaxInv = sortedByInvT[sortedByInvT.length - 1].invTp;
  const fitLine = {
    xInvTp1000: [xMinInv * 1000, xMaxInv * 1000],
    yFitted: [
      fit.slope * xMinInv + fit.intercept,
      fit.slope * xMaxInv + fit.intercept,
    ],
  };

  return {
    mode: 'kissinger',
    eaKjMol,
    eaStdErrKjMol,
    preExpA,
    preExpUnit: resolvedParams.betaUnit === 'K_s' ? 's⁻¹' : 'min⁻¹',
    lnA,
    slope: fit.slope,
    intercept: fit.intercept,
    r2: fit.r2,
    rmse: fit.rmse,
    pointCount: points.length,
    betaRatio,
    points,
    fitLine,
    resolvedParams,
    warnings,
  };
}

// ============================================================================
// MODO 2 — ISOCONVERSIONAL (OFW · ASTM E1641 + KAS)
// ============================================================================

/**
 * Calcula a energia de ativação aparente dependente da conversão $E_a(\alpha)$
 * pelos métodos isoconversionais integrais de Ozawa–Flynn–Wall (OFW, ASTM E1641)
 * e Kissinger–Akahira–Sunose (KAS).
 */
export function computeIsoconversional(
  input: IsoconversionalInput,
  params?: IsoconversionalParams,
): IsoconversionalResult {
  const resolvedParams: ResolvedIsoconversionalParams = {
    tempUnit: params?.tempUnit ?? defaultIsoconversionalParams.tempUnit,
    valueType: params?.valueType ?? defaultIsoconversionalParams.valueType,
    alphaMin: params?.alphaMin ?? defaultIsoconversionalParams.alphaMin,
    alphaMax: params?.alphaMax ?? defaultIsoconversionalParams.alphaMax,
    alphaStep: params?.alphaStep ?? defaultIsoconversionalParams.alphaStep,
  };

  if (
    !Number.isFinite(resolvedParams.alphaMin) ||
    !Number.isFinite(resolvedParams.alphaMax) ||
    !Number.isFinite(resolvedParams.alphaStep) ||
    resolvedParams.alphaStep <= 0 ||
    resolvedParams.alphaMin <= 0 ||
    resolvedParams.alphaMax >= 1 ||
    resolvedParams.alphaMin > resolvedParams.alphaMax
  ) {
    throw new Error(
      'Faixa de conversão inválida: exige 0 < alphaMin <= alphaMax < 1 e alphaStep > 0.',
    );
  }

  const validCurvesRaw = input.curves.filter(
    (c) =>
      Number.isFinite(c.beta) &&
      c.beta > 0 &&
      c.temp.length >= 2 &&
      c.temp.length === c.value.length,
  );

  if (validCurvesRaw.length < 3) {
    throw new Error(
      `A análise isoconversional (OFW/KAS) exige pelo menos 3 curvas válidas com β > 0 (encontradas: ${validCurvesRaw.length}).`,
    );
  }

  const distinctBetas = new Set(
    validCurvesRaw.map((c) => Number(c.beta.toPrecision(8))),
  );
  if (distinctBetas.size < 3) {
    throw new Error(
      `A análise isoconversional exige pelo menos 3 taxas de aquecimento β distintas (encontradas: ${distinctBetas.size}).`,
    );
  }

  // Ordenar curvas por taxa de aquecimento crescente
  const sortedRaw = [...validCurvesRaw].sort((a, b) => a.beta - b.beta);

  // Processar cada curva em T (K e °C) e conversão α(T) monótona em [0, 1]
  const processedCurves: Array<{
    label: string;
    beta: number;
    tempK: number[];
    tempC: number[];
    alpha: number[];
  }> = [];

  for (const curve of sortedRaw) {
    const pairs: Array<{ tempK: number; val: number }> = [];
    for (let i = 0; i < curve.temp.length; i += 1) {
      const t = curve.temp[i];
      const v = curve.value[i];
      if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
      const tempK = toKelvin(t, resolvedParams.tempUnit);
      if (tempK > 0) {
        pairs.push({ tempK, val: v });
      }
    }

    if (pairs.length < 2) {
      throw new Error(
        `Curva "${curve.label}" possui menos de 2 pontos válidos.`,
      );
    }

    pairs.sort((a, b) => a.tempK - b.tempK);

    const tempK = pairs.map((p) => p.tempK);
    const tempC = tempK.map(toCelsius);
    const alpha: number[] = new Array<number>(pairs.length);

    if (resolvedParams.valueType === 'alpha') {
      let runningMax = 0;
      for (let i = 0; i < pairs.length; i += 1) {
        const a = clamp01(pairs[i].val);
        if (a > runningMax) runningMax = a;
        alpha[i] = runningMax;
      }
    } else {
      // TGA: α = (m0 - m(T)) / (m0 - mf)
      const m0 = pairs[0].val;
      const mf = pairs[pairs.length - 1].val;
      const deltaM = m0 - mf;
      if (Math.abs(deltaM) < 1e-9) {
        throw new Error(
          `Curva "${curve.label}" não apresenta variação de massa significativa (m0 ≈ mf).`,
        );
      }
      let runningMax = 0;
      for (let i = 0; i < pairs.length; i += 1) {
        const a = clamp01((m0 - pairs[i].val) / deltaM);
        if (a > runningMax) runningMax = a;
        alpha[i] = runningMax;
      }
    }

    processedCurves.push({
      label: curve.label,
      beta: curve.beta,
      tempK,
      tempC,
      alpha,
    });
  }

  // Gerar grade de níveis α
  const alphaGrid: number[] = [];
  const stepCount = Math.floor(
    (resolvedParams.alphaMax - resolvedParams.alphaMin) /
      resolvedParams.alphaStep +
      1e-9,
  );
  for (let k = 0; k <= stepCount; k += 1) {
    const a = Number(
      (resolvedParams.alphaMin + k * resolvedParams.alphaStep).toFixed(6),
    );
    if (a <= resolvedParams.alphaMax + 1e-9 && a > 0 && a < 1) {
      alphaGrid.push(a);
    }
  }

  if (alphaGrid.length === 0) {
    throw new Error('Nenhum nível de conversão α válido foi gerado.');
  }

  const warnings: AnalysisWarning[] = [];
  const levels: IsoconversionalAlphaResult[] = [];
  let lowR2Count = 0;

  for (const alphaLevel of alphaGrid) {
    const tempsK: number[] = [];
    const tempsC: number[] = [];
    const betas: number[] = [];
    const labels: string[] = [];

    for (const c of processedCurves) {
      const tK = interpolateXAtY(c.tempK, c.alpha, alphaLevel);
      if (tK !== null && Number.isFinite(tK) && tK > 0) {
        tempsK.push(tK);
        tempsC.push(toCelsius(tK));
        betas.push(c.beta);
        labels.push(c.label);
      }
    }

    if (tempsK.length < 3) {
      warnings.push({
        code: 'ISOCONV_ALPHA_SKIPPED',
        level: 'warning',
        message: `Nível α = ${alphaLevel.toFixed(2)} ignorado: apenas ${tempsK.length} curvas cruzaram esta conversão.`,
      });
      continue;
    }

    const invT = tempsK.map((tk) => 1 / tk);
    const yOfw = betas.map((b) => Math.log(b));
    const yKas = betas.map((b, idx) =>
      Math.log(b / (tempsK[idx] * tempsK[idx])),
    );

    const fitOfw = linearRegression(invT, yOfw);
    const fitKas = linearRegression(invT, yKas);

    // OFW (Doyle / ASTM E1641): Ea = -slope * R / (1.0516 * 1000)
    const eaOfwKjMol = (-fitOfw.slope * GAS_CONSTANT_R) / (1.0516 * 1000);
    const eaOfwErr =
      (fitOfw.slopeStandardError * GAS_CONSTANT_R) / (1.0516 * 1000);

    // KAS: Ea = -slope * R / 1000
    const eaKasKjMol = (-fitKas.slope * GAS_CONSTANT_R) / 1000;
    const eaKasErr = (fitKas.slopeStandardError * GAS_CONSTANT_R) / 1000;

    if (fitOfw.r2 < 0.95 || fitKas.r2 < 0.95) {
      lowR2Count += 1;
    }

    const linePoints: IsoconversionalLinePoint[] = betas.map((b, idx) => {
      const x = invT[idx];
      return {
        label: labels[idx],
        beta: b,
        tempC: tempsC[idx],
        tempK: tempsK[idx],
        invT1000: x * 1000,
        yOfw: yOfw[idx],
        yOfwFit: fitOfw.slope * x + fitOfw.intercept,
        yKas: yKas[idx],
        yKasFit: fitKas.slope * x + fitKas.intercept,
      };
    });

    levels.push({
      alpha: alphaLevel,
      temperaturesC: tempsC,
      temperaturesK: tempsK,
      betas,
      eaOfwKjMol,
      eaOfwErr,
      r2Ofw: fitOfw.r2,
      slopeOfw: fitOfw.slope,
      interceptOfw: fitOfw.intercept,
      eaKasKjMol,
      eaKasErr,
      r2Kas: fitKas.r2,
      slopeKas: fitKas.slope,
      interceptKas: fitKas.intercept,
      points: linePoints,
    });
  }

  if (levels.length === 0) {
    throw new Error(
      'Não foi possível ajustar nenhum nível de conversão α. Verifique se as curvas cobrem a faixa selecionada.',
    );
  }

  const ofwStats = meanAndSampleStd(levels.map((l) => l.eaOfwKjMol));
  const kasStats = meanAndSampleStd(levels.map((l) => l.eaKasKjMol));

  const cvOfwPct =
    Math.abs(ofwStats.mean) > 1e-9
      ? (ofwStats.std / Math.abs(ofwStats.mean)) * 100
      : 0;
  const cvKasPct =
    Math.abs(kasStats.mean) > 1e-9
      ? (kasStats.std / Math.abs(kasStats.mean)) * 100
      : 0;

  const firstKas = levels[0].eaKasKjMol;
  const lastKas = levels[levels.length - 1].eaKasKjMol;
  const firstOfw = levels[0].eaOfwKjMol;
  const lastOfw = levels[levels.length - 1].eaOfwKjMol;

  const endToEndKasPct =
    Math.abs(kasStats.mean) > 1e-9
      ? (Math.abs(lastKas - firstKas) / Math.abs(kasStats.mean)) * 100
      : 0;
  const endToEndOfwPct =
    Math.abs(ofwStats.mean) > 1e-9
      ? (Math.abs(lastOfw - firstOfw) / Math.abs(ofwStats.mean)) * 100
      : 0;
  const eaVariationPct = Math.max(endToEndKasPct, endToEndOfwPct);

  const isMultiStepSuggested =
    cvKasPct > 10 || cvOfwPct > 10 || eaVariationPct > 15;

  if (isMultiStepSuggested) {
    warnings.push({
      code: 'ISOCONV_MULTISTEP_MECHANISM',
      level: 'warning',
      message: `Variação expressiva de Ea(α) (CV_KAS = ${cvKasPct.toFixed(1)}%, CV_OFW = ${cvOfwPct.toFixed(1)}%, variação extremo-a-extremo = ${eaVariationPct.toFixed(1)}%). Indica cinética multietapa ou mecanismo variável ao longo da conversão; um modelo de etapa única não é adequado.`,
    });
  }

  if (lowR2Count > 0) {
    warnings.push({
      code: 'ISOCONV_LOW_R2',
      level: 'warning',
      message: `${lowR2Count} nível(is) de conversão α apresentaram R² < 0,95 nos ajustes lineares OFW/KAS.`,
    });
  }

  const curvesOut: IsoconversionalCurveProcessed[] = processedCurves.map(
    (c) => ({
      label: c.label,
      beta: c.beta,
      tempC: c.tempC,
      alpha: c.alpha,
    }),
  );

  return {
    mode: 'isoconversional',
    curveCount: processedCurves.length,
    levels,
    curves: curvesOut,
    meanEaOfw: ofwStats.mean,
    stdEaOfw: ofwStats.std,
    cvOfwPct,
    meanEaKas: kasStats.mean,
    stdEaKas: kasStats.std,
    cvKasPct,
    eaVariationPct,
    isMultiStepSuggested,
    resolvedParams,
    warnings,
  };
}

// ============================================================================
// MODO 3 — AVRAMI / JMAK (CRISTALIZAÇÃO ISOTÉRMICA)
// ============================================================================

function classifyAvramiExponent(n: number): string {
  if (!Number.isFinite(n)) return 'Expoente indefinido';
  if (n < 0.5) {
    return 'Expoente muito baixo (n < 0,5): possível controle difusional severo, cristalização secundária ou t₀ desajustado';
  }
  if (n < 1.5) {
    return 'Crescimento 1D (fibrilar/acicular) com nucleação instantânea ou crescimento controlado por difusão';
  }
  if (n < 2.5) {
    return 'Crescimento 2D (lamelar/disco) com nucleação instantânea ou crescimento 1D com nucleação esporádica';
  }
  if (n < 3.5) {
    return 'Crescimento esferulítico 3D com nucleação instantânea (atérmica) ou 2D com nucleação esporádica';
  }
  if (n <= 4.5) {
    return 'Crescimento esferulítico 3D com nucleação esporádica (térmica)';
  }
  return 'Expoente elevado (n > 4,5): possível crescimento em feixes/ramificado ou t₀ subestimado';
}

/**
 * Calcula o expoente de Avrami $n$, a constante cinética $k$ e o tempo de
 * meia-cristalização $t_{1/2}$ pelo modelo isotérmico de Avrami / JMAK:
 * $\ln(-\ln(1 - X(t))) = \ln k + n \cdot \ln(t - t_0)$.
 */
export function computeAvrami(
  input: AvramiInput,
  params?: AvramiParams,
): AvramiResult {
  const resolvedParams: ResolvedAvramiParams = {
    timeUnit: params?.timeUnit ?? defaultAvramiParams.timeUnit,
    fractionInput: params?.fractionInput ?? defaultAvramiParams.fractionInput,
    inductionTimeT0:
      params?.inductionTimeT0 ?? defaultAvramiParams.inductionTimeT0,
    fitAlphaMin: params?.fitAlphaMin ?? defaultAvramiParams.fitAlphaMin,
    fitAlphaMax: params?.fitAlphaMax ?? defaultAvramiParams.fitAlphaMax,
  };

  if (input.time.length !== input.fraction.length) {
    throw new Error(
      'Os vetores de tempo e fração/sinal devem ter o mesmo comprimento na análise de Avrami.',
    );
  }

  if (
    !Number.isFinite(resolvedParams.inductionTimeT0) ||
    resolvedParams.inductionTimeT0 < 0
  ) {
    throw new Error('O tempo de indução t0 deve ser finito e não negativo.');
  }

  if (
    resolvedParams.fitAlphaMin <= 0 ||
    resolvedParams.fitAlphaMax >= 1 ||
    resolvedParams.fitAlphaMin >= resolvedParams.fitAlphaMax
  ) {
    throw new Error(
      'Janela de ajuste inválida para Avrami: exige 0 < fitAlphaMin < fitAlphaMax < 1.',
    );
  }

  const rawPairs: Array<{ time: number; val: number }> = [];
  for (let i = 0; i < input.time.length; i += 1) {
    const t = input.time[i];
    const v = input.fraction[i];
    if (Number.isFinite(t) && Number.isFinite(v)) {
      rawPairs.push({ time: t, val: v });
    }
  }

  if (rawPairs.length < 4) {
    throw new Error(
      `A análise de Avrami exige pelo menos 4 pontos válidos (encontrados: ${rawPairs.length}).`,
    );
  }

  rawPairs.sort((a, b) => a.time - b.time);

  const times = rawPairs.map((p) => p.time);
  let fractions: number[];

  if (resolvedParams.fractionInput === 'fraction_0_1') {
    fractions = rawPairs.map((p) => clamp01(p.val));
  } else if (resolvedParams.fractionInput === 'percent_0_100') {
    fractions = rawPairs.map((p) => clamp01(p.val / 100));
  } else {
    // Integração cumulativa por regra dos trapézios para fluxo de calor isotérmico
    const cumArea: number[] = new Array<number>(rawPairs.length).fill(0);
    for (let i = 1; i < rawPairs.length; i += 1) {
      const dt = rawPairs[i].time - rawPairs[i - 1].time;
      const avgY = 0.5 * (rawPairs[i - 1].val + rawPairs[i].val);
      cumArea[i] = cumArea[i - 1] + avgY * dt;
    }
    const totalArea = cumArea[cumArea.length - 1];
    if (Math.abs(totalArea) < 1e-12) {
      throw new Error(
        'Área total nula ao integrar o sinal de fluxo de calor para Avrami.',
      );
    }
    fractions = cumArea.map((a) => clamp01(a / totalArea));
  }

  const t0 = resolvedParams.inductionTimeT0;
  const xFit: number[] = [];
  const yFit: number[] = [];
  const inWindowMask: boolean[] = new Array<boolean>(times.length).fill(false);

  for (let i = 0; i < times.length; i += 1) {
    const tEff = times[i] - t0;
    const xVal = fractions[i];
    if (
      tEff > 0 &&
      xVal >= resolvedParams.fitAlphaMin &&
      xVal <= resolvedParams.fitAlphaMax &&
      xVal > 0 &&
      xVal < 1
    ) {
      inWindowMask[i] = true;
      xFit.push(Math.log(tEff));
      yFit.push(Math.log(-Math.log(1 - xVal)));
    }
  }

  if (xFit.length < 4) {
    throw new Error(
      `São necessários pelo menos 4 pontos válidos na janela de ajuste [${resolvedParams.fitAlphaMin.toFixed(2)}, ${resolvedParams.fitAlphaMax.toFixed(2)}] com t > t0 (encontrados: ${xFit.length}).`,
    );
  }

  const fit = linearRegression(xFit, yFit);
  const avramiN = fit.slope;
  const avramiNErr = fit.slopeStandardError;
  const lnK = fit.intercept;
  const rateConstantK = Math.exp(lnK);

  const tHalfModelEff =
    avramiN > 0 && rateConstantK > 0
      ? Math.pow(Math.LN2 / rateConstantK, 1 / avramiN)
      : NaN;
  const tHalfModel = Number.isFinite(tHalfModelEff) ? tHalfModelEff + t0 : NaN;

  // t_1/2 experimental por interpolação linear direta em X = 0,50
  const tHalfExperimental = interpolateXAtY(times, fractions, 0.5);
  const tHalfDiffPct =
    tHalfExperimental !== null &&
    tHalfExperimental > 0 &&
    Number.isFinite(tHalfModel)
      ? (Math.abs(tHalfModel - tHalfExperimental) / tHalfExperimental) * 100
      : null;

  const warnings: AnalysisWarning[] = [];

  if (fit.r2 < 0.98) {
    warnings.push({
      code: 'AVRAMI_LOW_R2',
      level: 'warning',
      message: `Ajuste de Avrami com R² = ${fit.r2.toFixed(4)} (< 0,98). Pode indicar cristalização secundária, mudança de regime ou tempo de indução t₀ desajustado.`,
    });
  }

  if (avramiN < 0.5 || avramiN > 4.5) {
    warnings.push({
      code: 'AVRAMI_UNUSUAL_EXPONENT',
      level: 'warning',
      message: `Expoente de Avrami fora da faixa física usual (n = ${avramiN.toFixed(2)}, faixa típica 0,5–4,5). Verifique o tempo de indução t₀ e a janela de ajuste.`,
    });
  }

  if (tHalfDiffPct !== null && tHalfDiffPct > 10) {
    warnings.push({
      code: 'AVRAMI_THALF_MISMATCH',
      level: 'warning',
      message: `Divergência de ${tHalfDiffPct.toFixed(1)}% entre t₁/₂ do modelo (${tHalfModel.toFixed(2)} ${resolvedParams.timeUnit}) e t₁/₂ experimental (${tHalfExperimental!.toFixed(2)} ${resolvedParams.timeUnit}).`,
    });
  }

  const points: AvramiCurvePoint[] = times.map((t, i) => {
    const tEff = t - t0;
    const xVal = fractions[i];
    const predictedFraction =
      tEff > 0 && Number.isFinite(rateConstantK) && avramiN > 0
        ? 1 - Math.exp(-rateConstantK * Math.pow(tEff, avramiN))
        : 0;
    const canLog = tEff > 0 && xVal > 0 && xVal < 1;
    const lnTEff = canLog ? Math.log(tEff) : null;
    const lnNegLn1MinusX = canLog ? Math.log(-Math.log(1 - xVal)) : null;
    const yFitted =
      lnTEff !== null ? fit.slope * lnTEff + fit.intercept : null;

    return {
      index: i,
      time: t,
      tEff,
      fraction: xVal,
      predictedFraction,
      inFitWindow: inWindowMask[i],
      lnTEff,
      lnNegLn1MinusX,
      yFitted,
    };
  });

  const xFitMin = Math.min(...xFit);
  const xFitMax = Math.max(...xFit);
  const fitLine = {
    xLnTEff: [xFitMin, xFitMax],
    yFitted: [
      fit.slope * xFitMin + fit.intercept,
      fit.slope * xFitMax + fit.intercept,
    ],
  };

  return {
    mode: 'avrami',
    avramiN,
    avramiNErr,
    lnK,
    rateConstantK,
    rateConstantUnit: `${resolvedParams.timeUnit}⁻ⁿ`,
    r2: fit.r2,
    rmse: fit.rmse,
    tHalfModel,
    tHalfModelEff,
    tHalfExperimental,
    tHalfDiffPct,
    timeUnit: resolvedParams.timeUnit,
    mechanismHint: classifyAvramiExponent(avramiN),
    pointCount: points.length,
    fitPointCount: xFit.length,
    points,
    fitLine,
    resolvedParams,
    warnings,
  };
}
