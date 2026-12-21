import {
  HC_EV_NM,
  type LuminescenceDeconvolutionComponent,
  type LuminescenceDeconvolutionParams,
  type LuminescenceDeconvolutionPeakSeed,
  type LuminescenceDeconvolutionResult,
  type LuminescencePeak,
  type LuminescencePeakProfile,
} from './schema.ts';

const LN2 = Math.LN2;
const FOUR_LN2 = 4 * LN2;
const SQRT_PI_OVER_LN2 = Math.sqrt(Math.PI / LN2);

/**
 * Avalia perfil Lorentziano em λ (nm).
 */
export function evalLorentzianNm(
  x: number,
  amplitude: number,
  centerNm: number,
  fwhmNm: number,
): number {
  const halfW = Math.max(1e-9, fwhmNm * 0.5);
  const t = (x - centerNm) / halfW;
  return amplitude / (1 + t * t);
}

/**
 * Avalia perfil Gaussiano em λ (nm).
 */
export function evalGaussianNm(
  x: number,
  amplitude: number,
  centerNm: number,
  fwhmNm: number,
): number {
  const w = Math.max(1e-9, fwhmNm);
  const u = (x - centerNm) / w;
  return amplitude * Math.exp(-FOUR_LN2 * u * u);
}

/**
 * Avalia perfil Pseudo-Voigt em λ (nm).
 */
export function evalPseudoVoigtNm(
  x: number,
  amplitude: number,
  centerNm: number,
  fwhmNm: number,
  eta: number,
): number {
  const clamped = Math.max(0, Math.min(1, eta));
  return (
    clamped * evalLorentzianNm(x, amplitude, centerNm, fwhmNm) +
    (1 - clamped) * evalGaussianNm(x, amplitude, centerNm, fwhmNm)
  );
}

/**
 * Avalia qualquer perfil suportado (`lorentzian`, `gaussian`, `pseudo_voigt`).
 */
export function evalLuminescenceProfile(
  x: number,
  profile: LuminescencePeakProfile,
  amplitude: number,
  centerNm: number,
  fwhmNm: number,
  eta: number,
): number {
  if (profile === 'lorentzian') return evalLorentzianNm(x, amplitude, centerNm, fwhmNm);
  if (profile === 'gaussian') return evalGaussianNm(x, amplitude, centerNm, fwhmNm);
  return evalPseudoVoigtNm(x, amplitude, centerNm, fwhmNm, eta);
}

/**
 * Área analítica exata de uma banda (em u.a.·nm):
 * - Lorentziana: `(π/2) A w`
 * - Gaussiana: `(1/2) √(π / ln 2) A w`
 * - Pseudo-Voigt: `η Area_L + (1 - η) Area_G`
 */
export function computeLuminescenceAnalyticalArea(
  profile: LuminescencePeakProfile,
  amplitude: number,
  fwhmNm: number,
  eta: number,
): number {
  const a = Math.max(0, amplitude);
  const w = Math.max(0, fwhmNm);
  const areaL = 0.5 * Math.PI * a * w;
  const areaG = 0.5 * SQRT_PI_OVER_LN2 * a * w;
  if (profile === 'lorentzian') return areaL;
  if (profile === 'gaussian') return areaG;
  const clamped = Math.max(0, Math.min(1, eta));
  return clamped * areaL + (1 - clamped) * areaG;
}

/**
 * Converte FWHM em nm centrada em `centerNm` para largura em energia (eV):
 * `ΔE ≈ HC_EV_NM * (1/(λ - w/2) - 1/(λ + w/2))`.
 */
export function fwhmNmToEv(centerNm: number, fwhmNm: number): number {
  if (!Number.isFinite(centerNm) || !Number.isFinite(fwhmNm) || fwhmNm <= 0) {
    return 0;
  }
  const left = centerNm - fwhmNm * 0.5;
  const right = centerNm + fwhmNm * 0.5;
  if (left > 1) {
    return HC_EV_NM * (1 / left - 1 / right);
  }
  return (HC_EV_NM * fwhmNm) / Math.max(1, centerNm * centerNm);
}

/**
 * Cria sementes iniciais de deconvolução a partir dos picos detectados estritamente
 * dentro da janela `[fitMinNm, fitMaxNm]`. Se nenhum pico estiver dentro da janela,
 * cria 1 semente centralizada no ponto médio com largura inicial de 15% da janela.
 */
export function buildLuminescenceSeedsFromPeaks(
  peaks: readonly LuminescencePeak[],
  fitMinNm: number,
  fitMaxNm: number,
  defaultProfile: LuminescencePeakProfile = 'gaussian',
): LuminescenceDeconvolutionPeakSeed[] {
  const lo = Math.min(fitMinNm, fitMaxNm);
  const hi = Math.max(fitMinNm, fitMaxNm);
  const defaultEta =
    defaultProfile === 'lorentzian' ? 1 : defaultProfile === 'gaussian' ? 0 : 0.5;

  const inWindow = peaks.filter(
    (p) =>
      Number.isFinite(p.wavelengthNm) &&
      p.wavelengthNm >= lo &&
      p.wavelengthNm <= hi,
  );

  if (inWindow.length === 0) {
    const span = Math.max(1, hi - lo);
    const mid = Math.round(0.5 * (lo + hi) * 10) / 10;
    const fwhm = Math.max(2, Math.round(span * 0.15 * 10) / 10);
    return [
      {
        id: 'band-1',
        label: 'Banda 1',
        centerNm: mid,
        fwhmNm: fwhm,
        profile: defaultProfile,
        eta: defaultEta,
        lockCenter: false,
        lockFwhm: false,
      },
    ];
  }

  return inWindow.map((p, idx) => ({
    id: `band-${idx + 1}`,
    label: `Banda ${idx + 1}`,
    centerNm: Math.round(p.wavelengthNm * 10) / 10,
    fwhmNm: Math.max(2, Math.min(180, Math.round(p.fwhmNm * 10) / 10 || 20)),
    amplitude: Math.max(0, p.intensity),
    profile: defaultProfile,
    eta: defaultEta,
    lockCenter: false,
    lockFwhm: false,
  }));
}

/**
 * Resolve sistema linear A x = b por eliminação de Gauss com pivoteamento parcial.
 */
export function solveLinearSystem(matrixA: number[][], rhsB: number[]): number[] | null {
  const n = matrixA.length;
  if (n === 0) return [];
  const aug = matrixA.map((row, idx) => [...row, rhsB[idx]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < n; row += 1) {
      const cand = Math.abs(aug[row][col]);
      if (cand > maxAbs) {
        maxAbs = cand;
        pivotRow = row;
      }
    }
    if (!Number.isFinite(maxAbs) || maxAbs < 1e-18) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let j = col; j <= n; j += 1) aug[col][j] /= pivot;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j += 1) {
        aug[row][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row[n]);
}

interface InternalPeak {
  id: string;
  label: string;
  profile: LuminescencePeakProfile;
  amplitude: number;
  centerNm: number;
  fwhmNm: number;
  eta: number;
  lockCenter: boolean;
  lockFwhm: boolean;
}

interface ParamSlot {
  kind: 'amp' | 'center' | 'fwhm' | 'eta' | 'b0' | 'b1';
  peakIdx: number;
  min: number;
  max: number;
}

/**
 * Executa deconvolução multi-pico por Levenberg-Marquardt amortecido com Jacobiano analítico.
 */
export function fitLuminescenceDeconvolution(
  wavelengthNm: readonly number[],
  intensity: readonly number[],
  params: LuminescenceDeconvolutionParams,
  detectedPeaks: readonly LuminescencePeak[],
): LuminescenceDeconvolutionResult | null {
  const lo = Math.min(params.fitMinNm, params.fitMaxNm);
  const hi = Math.max(params.fitMinNm, params.fitMaxNm);

  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < wavelengthNm.length; i += 1) {
    const x = wavelengthNm[i];
    if (x >= lo && x <= hi) {
      xs.push(x);
      ys.push(intensity[i]);
    }
  }

  const nPts = xs.length;
  if (nPts < 6) return null;

  const seeds =
    params.peaks.length > 0
      ? params.peaks
      : buildLuminescenceSeedsFromPeaks(detectedPeaks, lo, hi, params.defaultProfile);

  if (seeds.length === 0) return null;

  const xMid = 0.5 * (xs[0] + xs[nPts - 1]);
  const xSpan = Math.max(1e-6, xs[nPts - 1] - xs[0]);
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < nPts; i += 1) {
    if (ys[i] < yMin) yMin = ys[i];
    if (ys[i] > yMax) yMax = ys[i];
  }
  const ySpan = Math.max(1e-9, yMax - yMin);

  const sampleAt = (targetX: number): number => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < nPts; i += 1) {
      const d = Math.abs(xs[i] - targetX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return Math.max(0, ys[bestIdx]);
  };

  const peaks: InternalPeak[] = seeds.map((s, idx) => {
    const amp =
      s.amplitude !== undefined && Number.isFinite(s.amplitude) && s.amplitude > 0
        ? s.amplitude
        : Math.max(ySpan * 0.1, sampleAt(s.centerNm));
    const eta =
      s.profile === 'lorentzian'
        ? 1
        : s.profile === 'gaussian'
          ? 0
          : Math.max(0, Math.min(1, s.eta ?? 0.5));
    return {
      id: s.id || `band-${idx + 1}`,
      label: s.label?.trim() || `Banda ${idx + 1}`,
      profile: s.profile,
      amplitude: amp,
      centerNm: Math.max(lo, Math.min(hi, s.centerNm)),
      fwhmNm: Math.max(0.5, Math.min(xSpan * 1.5, s.fwhmNm || 20)),
      eta,
      lockCenter: Boolean(s.lockCenter),
      lockFwhm: Boolean(s.lockFwhm),
    };
  });

  let b0 = params.localBaseline === 'none' ? 0 : Math.min(ys[0], ys[nPts - 1]);
  let b1 = 0;

  const slots: ParamSlot[] = [];
  for (let p = 0; p < peaks.length; p += 1) {
    const pk = peaks[p];
    slots.push({ kind: 'amp', peakIdx: p, min: 0, max: ySpan * 10 + Math.abs(yMax) * 5 });
    if (!pk.lockCenter) {
      slots.push({ kind: 'center', peakIdx: p, min: lo, max: hi });
    }
    if (!pk.lockFwhm) {
      slots.push({ kind: 'fwhm', peakIdx: p, min: 0.5, max: Math.max(300, xSpan * 1.5) });
    }
    if (pk.profile === 'pseudo_voigt') {
      slots.push({ kind: 'eta', peakIdx: p, min: 0, max: 1 });
    }
  }
  if (params.localBaseline === 'constant' || params.localBaseline === 'linear') {
    slots.push({ kind: 'b0', peakIdx: -1, min: yMin - ySpan, max: yMax + ySpan });
  }
  if (params.localBaseline === 'linear') {
    slots.push({ kind: 'b1', peakIdx: -1, min: -ySpan * 5, max: ySpan * 5 });
  }

  const nParams = slots.length;
  if (nParams === 0 || nPts <= nParams) return null;

  const pack = (): number[] =>
    slots.map((slot) => {
      if (slot.kind === 'b0') return b0;
      if (slot.kind === 'b1') return b1;
      const pk = peaks[slot.peakIdx];
      if (slot.kind === 'amp') return pk.amplitude;
      if (slot.kind === 'center') return pk.centerNm;
      if (slot.kind === 'fwhm') return pk.fwhmNm;
      return pk.eta;
    });

  const unpack = (vec: readonly number[]) => {
    for (let k = 0; k < slots.length; k += 1) {
      const slot = slots[k];
      const v = Math.max(slot.min, Math.min(slot.max, vec[k]));
      if (slot.kind === 'b0') b0 = v;
      else if (slot.kind === 'b1') b1 = v;
      else {
        const pk = peaks[slot.peakIdx];
        if (slot.kind === 'amp') pk.amplitude = v;
        else if (slot.kind === 'center') pk.centerNm = v;
        else if (slot.kind === 'fwhm') pk.fwhmNm = v;
        else pk.eta = v;
      }
    }
  };

  const evaluateAll = (): { pred: number[]; ssr: number } => {
    const pred = new Array<number>(nPts);
    let ssr = 0;
    for (let i = 0; i < nPts; i += 1) {
      const x = xs[i];
      const u = (x - xMid) / (xSpan * 0.5);
      let val = b0 + b1 * u;
      for (let p = 0; p < peaks.length; p += 1) {
        const pk = peaks[p];
        val += evalLuminescenceProfile(x, pk.profile, pk.amplitude, pk.centerNm, pk.fwhmNm, pk.eta);
      }
      pred[i] = val;
      const r = ys[i] - val;
      ssr += r * r;
    }
    return { pred, ssr };
  };

  let currentVec = pack();
  let { pred, ssr } = evaluateAll();
  let damping = 1e-3;
  let converged = false;
  let iterations = 0;
  const maxIter = Math.max(10, Math.min(300, Math.round(params.maxIterations || 80)));

  for (let iter = 0; iter < maxIter; iter += 1) {
    iterations = iter + 1;
    const jtj: number[][] = Array.from({ length: nParams }, () =>
      new Array<number>(nParams).fill(0),
    );
    const jtr = new Array<number>(nParams).fill(0);
    const jacRow = new Array<number>(nParams);

    for (let i = 0; i < nPts; i += 1) {
      const x = xs[i];
      const r = ys[i] - pred[i];
      const uNorm = (x - xMid) / (xSpan * 0.5);

      for (let k = 0; k < nParams; k += 1) {
        const slot = slots[k];
        if (slot.kind === 'b0') {
          jacRow[k] = 1;
        } else if (slot.kind === 'b1') {
          jacRow[k] = uNorm;
        } else {
          const pk = peaks[slot.peakIdx];
          const dx = x - pk.centerNm;
          const w = Math.max(1e-9, pk.fwhmNm);
          const halfW = 0.5 * w;
          const t = dx / halfW;
          const denomL = 1 + t * t;
          const L1 = 1 / denomL;
          const uG = dx / w;
          const G1 = Math.exp(-FOUR_LN2 * uG * uG);
          const eta = pk.profile === 'lorentzian' ? 1 : pk.profile === 'gaussian' ? 0 : pk.eta;

          if (slot.kind === 'amp') {
            jacRow[k] = eta * L1 + (1 - eta) * G1;
          } else if (slot.kind === 'center') {
            const dL = (pk.amplitude * 2 * t) / (halfW * denomL * denomL);
            const dG = (pk.amplitude * 2 * FOUR_LN2 * dx * G1) / (w * w);
            jacRow[k] = eta * dL + (1 - eta) * dG;
          } else if (slot.kind === 'fwhm') {
            const dL = (pk.amplitude * 2 * t * t) / (w * denomL * denomL);
            const dG = (pk.amplitude * 2 * FOUR_LN2 * uG * uG * G1) / w;
            jacRow[k] = eta * dL + (1 - eta) * dG;
          } else {
            jacRow[k] = pk.amplitude * (L1 - G1);
          }
        }
      }

      for (let a = 0; a < nParams; a += 1) {
        const ja = jacRow[a];
        jtr[a] += ja * r;
        for (let b = a; b < nParams; b += 1) {
          jtj[a][b] += ja * jacRow[b];
        }
      }
    }

    for (let a = 0; a < nParams; a += 1) {
      for (let b = 0; b < a; b += 1) {
        jtj[a][b] = jtj[b][a];
      }
    }

    let accepted = false;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const damped = jtj.map((row, a) =>
        row.map((val, b) => (a === b ? val + damping * Math.max(val, 1e-6) : val)),
      );
      const step = solveLinearSystem(damped, jtr);
      if (!step) {
        damping *= 10;
        continue;
      }
      const candVec = currentVec.map((v, k) =>
        Math.max(slots[k].min, Math.min(slots[k].max, v + step[k])),
      );
      unpack(candVec);
      const candEval = evaluateAll();
      if (candEval.ssr < ssr) {
        const relImprove = (ssr - candEval.ssr) / Math.max(ssr, 1e-18);
        currentVec = candVec;
        pred = candEval.pred;
        ssr = candEval.ssr;
        damping = Math.max(1e-7, damping * 0.3);
        accepted = true;
        if (relImprove < 1e-8) {
          converged = true;
        }
        break;
      } else {
        unpack(currentVec);
        damping = Math.min(1e9, damping * 5);
      }
    }

    if (converged || !accepted) {
      if (!accepted && damping >= 1e7) converged = true;
      break;
    }
  }

  // Estatísticas de ajuste
  let yMean = 0;
  for (let i = 0; i < nPts; i += 1) yMean += ys[i];
  yMean /= nPts;
  let sst = 0;
  for (let i = 0; i < nPts; i += 1) {
    const d = ys[i] - yMean;
    sst += d * d;
  }
  const r2 = sst > 1e-18 ? Math.max(0, 1 - ssr / sst) : 1;
  const dof = Math.max(1, nPts - nParams);
  const r2Adjusted =
    nPts > nParams + 1 ? 1 - ((1 - r2) * (nPts - 1)) / (nPts - nParams - 1) : r2;
  const rmse = Math.sqrt(ssr / nPts);
  const reducedChi2 = ssr / dof;

  const localBaselineCurve = xs.map((x) => {
    const u = (x - xMid) / (xSpan * 0.5);
    return b0 + b1 * u;
  });
  const residuals = ys.map((y, i) => y - pred[i]);

  const rawComponents = peaks.map((pk) => {
    const area = computeLuminescenceAnalyticalArea(pk.profile, pk.amplitude, pk.fwhmNm, pk.eta);
    const curve = xs.map((x) =>
      evalLuminescenceProfile(x, pk.profile, pk.amplitude, pk.centerNm, pk.fwhmNm, pk.eta),
    );
    return {
      pk,
      area,
      curve,
    };
  });

  rawComponents.sort((a, b) => a.pk.centerNm - b.pk.centerNm);
  const totalArea = rawComponents.reduce((acc, item) => acc + item.area, 0);

  const components: LuminescenceDeconvolutionComponent[] = rawComponents.map(
    ({ pk, area, curve }) => ({
      id: pk.id,
      label: pk.label,
      profile: pk.profile,
      centerNm: pk.centerNm,
      energyEv: pk.centerNm > 0 ? HC_EV_NM / pk.centerNm : 0,
      amplitude: pk.amplitude,
      fwhmNm: pk.fwhmNm,
      fwhmEv: fwhmNmToEv(pk.centerNm, pk.fwhmNm),
      eta: pk.eta,
      area,
      areaFractionPct: totalArea > 1e-12 ? (area / totalArea) * 100 : 0,
      curve,
    }),
  );

  // Converte inclinação da coordenada normalizada u para unidade física (u.a. / nm)
  const physicalSlope =
    params.localBaseline === 'linear' ? b1 / (xSpan * 0.5) : 0;

  return {
    fitMinNm: xs[0],
    fitMaxNm: xs[nPts - 1],
    defaultProfile: params.defaultProfile,
    localBaseline: params.localBaseline,
    baselineIntercept: b0,
    baselineSlope: physicalSlope,
    wavelengthNm: xs,
    experimental: ys,
    fittedEnvelope: pred,
    residuals,
    localBaselineCurve,
    components,
    r2,
    r2Adjusted,
    rmse,
    reducedChi2,
    iterations,
    converged,
  };
}
