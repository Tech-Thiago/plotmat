import type { CsvLocale } from '../../core/export/index.ts';
import type { ScientificTableData } from '../../core/export/tableExport.ts';
import type {
  LuminescenceBaselineMethod,
  LuminescenceMode,
  LuminescencePeakProfile,
  LuminescenceResult,
} from './schema.ts';

function fmtPt(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',');
}

function fmtLocale(
  value: number | null | undefined,
  decimals: number,
  locale: CsvLocale,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  const s = value.toFixed(decimals);
  return locale === 'pt-BR' ? s.replace('.', ',') : s;
}

const MODE_LABEL: Record<LuminescenceMode, string> = {
  spectrum: 'Espectro de Emissão / Excitação (PL / PLE)',
  quenching: 'Supressão de Luminescência (Stern–Volmer)',
  lifetime: 'Decaimento de Tempo de Vida (TCSPC)',
  thermoluminescence: 'Termoluminescência (Curva Glow)',
};

const BASELINE_LABEL: Record<LuminescenceBaselineMethod, string> = {
  none: 'Nenhuma',
  linear: 'Linear (extremos)',
  asls: 'AsLS (Eilers & Boelens)',
  poly_anchor: 'Polinomial (pontos âncora)',
};

const PROFILE_LABEL: Record<LuminescencePeakProfile, string> = {
  lorentzian: 'Lorentziana',
  gaussian: 'Gaussiana',
  pseudo_voigt: 'Pseudo-Voigt',
};

/**
 * Gera cabeçalho de metadados comentados (`# `) para arquivos CSV exportados,
 * registrando todos os parâmetros aplicados no modo ativo para reprodutibilidade.
 */
export function buildLuminescenceCsvMetadataHeader(
  sampleName: string,
  result: LuminescenceResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const p = result.resolvedParams;
  const f = (v: number, dec: number) => fmtLocale(v, dec, locale);
  const lines: string[] = [
    '# PlotMat — Protocolo Reprodutivel de Espectroscopia de Luminescencia',
    `# Amostra: ${sampleName}`,
    `# Modo de analise: ${MODE_LABEL[result.mode]}`,
  ];

  if (result.mode === 'spectrum' && result.spectrum) {
    const sp = result.spectrum;
    lines.push(
      `# Tipo de espectro: ${sp.spectrumType === 'emission' ? 'Emissao (PL)' : 'Excitacao (PLE)'}`,
    );
    if (p.excitationWavelengthNm !== null) {
      lines.push(`# Comprimento de onda de excitacao (lambda_exc): ${f(p.excitationWavelengthNm, 1)} nm`);
    }
    if (p.emissionWavelengthNm !== null) {
      lines.push(`# Comprimento de onda de emissao monitorada (lambda_em): ${f(p.emissionWavelengthNm, 1)} nm`);
    }
    lines.push(`# Linha de base: ${BASELINE_LABEL[p.baselineMethod]}`);
    lines.push(
      p.smoothing.enabled
        ? `# Suavizacao Savitzky-Golay: ativa (janela = ${p.smoothing.windowSize}; ordem = ${p.smoothing.polyOrder})`
        : '# Suavizacao Savitzky-Golay: inativa',
    );
    lines.push(`# Normalizacao: ${p.normalization}`);
    if (sp.stokesShift) {
      lines.push(
        `# Deslocamento de Stokes: Delta_lambda = ${f(sp.stokesShift.deltaLambdaNm, 2)} nm; Delta_nu = ${f(sp.stokesShift.deltaWavenumberCm1, 1)} cm^-1; Delta_E = ${f(sp.stokesShift.deltaEnergyEv, 4)} eV`,
      );
    }
    if (sp.cie1931) {
      lines.push(
        `# CIE 1931: x = ${f(sp.cie1931.x, 4)}; y = ${f(sp.cie1931.y, 4)}${sp.cie1931.cctK !== null ? `; CCT = ${f(sp.cie1931.cctK, 0)} K` : ''}; pureza = ${f(sp.cie1931.colorPurityPct, 1)}%`,
      );
    }
    if (sp.deconvolution) {
      const d = sp.deconvolution;
      lines.push(
        `# Deconvolucao multi-pico: perfil ${PROFILE_LABEL[d.defaultProfile]}; janela ${f(d.fitMinNm, 1)}-${f(d.fitMaxNm, 1)} nm; componentes = ${d.components.length}; R^2 = ${f(d.r2, 5)}; RMSE = ${f(d.rmse, 5)}`,
      );
    }
  } else if (result.mode === 'quenching' && result.quenching) {
    const q = result.quenching;
    lines.push(`# Unidade de concentracao [Q]: ${q.concentrationUnit}`);
    lines.push(`# F0 utilizado: ${f(q.f0Used, 4)} (origem: ${q.f0Source})`);
    lines.push(
      `# Ajuste Stern-Volmer: K_SV = ${f(q.ksv, 5)} ${q.concentrationUnit}^-1 (${q.ksvMolar.toExponential(3)} M^-1); intercepto = ${f(q.intercept, 4)}; R^2 = ${f(q.r2, 5)}`,
    );
    if (q.tau0Ns !== null && q.kqMolarPerS !== null) {
      lines.push(
        `# Tempo de vida tau0 = ${f(q.tau0Ns, 2)} ns; constante bimolecular k_q = ${q.kqMolarPerS.toExponential(3)} M^-1 s^-1`,
      );
    }
    if (q.doubleLogFit) {
      lines.push(
        `# Ajuste log-log: n = ${f(q.doubleLogFit.bindingSitesN, 3)}; log10(K_a) = ${f(q.doubleLogFit.logKa, 3)}; R^2 = ${f(q.doubleLogFit.r2, 5)}`,
      );
    }
  } else if (result.mode === 'lifetime' && result.lifetime) {
    const lt = result.lifetime;
    lines.push(
      `# Modelo de decaimento: ${lt.model === 'bi' ? 'Biexponencial' : 'Monoexponencial'} (unidade: ${lt.timeUnit})`,
    );
    lines.push(`# Janela de ajuste: t0 = ${f(lt.t0, 3)} a ${f(lt.tEnd, 3)} ${lt.timeUnit}`);
    lines.push(
      `# Parametros: y0 = ${f(lt.y0, 3)}; A1 = ${f(lt.a1, 3)}; tau1 = ${f(lt.tau1, 4)} ${lt.timeUnit}${lt.tau2 !== null && lt.a2 !== null ? `; A2 = ${f(lt.a2, 3)}; tau2 = ${f(lt.tau2, 4)} ${lt.timeUnit}` : ''}`,
    );
    lines.push(
      `# Tempos medios: <tau>_amp = ${f(lt.tauAvgAmp, 4)} ${lt.timeUnit}; <tau>_int = ${f(lt.tauAvgInt, 4)} ${lt.timeUnit}; R^2 = ${f(lt.r2, 5)}; RMSE = ${f(lt.rmse, 4)}`,
    );
  } else if (result.mode === 'thermoluminescence' && result.thermoluminescence) {
    const tl = result.thermoluminescence;
    lines.push(`# Unidade de temperatura: ${tl.temperatureUnit === 'C' ? 'degC' : 'K'}`);
    lines.push(`# Taxa de aquecimento beta: ${f(tl.heatingRateKPerS, 2)} K/s`);
    lines.push(`# Linha de base termica: ${BASELINE_LABEL[p.tlBaselineMethod]}`);
    lines.push(`# Picos glow detectados: ${tl.peaks.length}`);
  }

  return lines;
}

/**
 * Gera CSV dos dados processados com cabeçalho de metadados `#`.
 */
export function buildLuminescenceProcessedCsv(
  sampleName: string,
  result: LuminescenceResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const meta = buildLuminescenceCsvMetadataHeader(sampleName, result, locale);
  const f = (v: number | null | undefined, d = 5) => fmtLocale(v, d, locale);
  const lines = [...meta];

  if (result.mode === 'spectrum' && result.spectrum) {
    const sp = result.spectrum;
    lines.push(
      ['lambda_nm', 'raw_intensity', 'smoothed_intensity', 'baseline', 'processed_intensity'].join(
        sep,
      ),
    );
    for (let i = 0; i < sp.wavelengthNm.length; i += 1) {
      lines.push(
        [
          f(sp.wavelengthNm[i], 3),
          f(sp.rawIntensity[i], 4),
          f(sp.smoothedIntensity[i], 4),
          f(sp.baseline[i], 4),
          f(sp.processedIntensity[i], 6),
        ].join(sep),
      );
    }
  } else if (result.mode === 'quenching' && result.quenching) {
    const q = result.quenching;
    lines.push(
      [`Q_${q.concentrationUnit}`, 'F', 'F0_over_F', 'F0_over_F_fit', 'residual'].join(sep),
    );
    for (const pt of q.points) {
      lines.push(
        [
          f(pt.concentration, 5),
          f(pt.intensity, 4),
          f(pt.f0OverF, 5),
          f(pt.predictedF0OverF, 5),
          f(pt.residual, 5),
        ].join(sep),
      );
    }
  } else if (result.mode === 'lifetime' && result.lifetime) {
    const lt = result.lifetime;
    lines.push([`time_${lt.timeUnit}`, 'experimental', 'fit', 'residual'].join(sep));
    for (let i = 0; i < lt.fitTime.length; i += 1) {
      lines.push(
        [
          f(lt.fitTime[i], 4),
          f(lt.fitExperimental[i], 4),
          f(lt.fitCurve[i], 4),
          f(lt.residuals[i], 4),
        ].join(sep),
      );
    }
  } else if (result.mode === 'thermoluminescence' && result.thermoluminescence) {
    const tl = result.thermoluminescence;
    lines.push(
      [
        `T_${tl.temperatureUnit}`,
        'T_K',
        'raw_TL',
        'baseline',
        'processed_TL',
      ].join(sep),
    );
    for (let i = 0; i < tl.temperatureK.length; i += 1) {
      lines.push(
        [
          f(tl.temperatureDisplay[i], 2),
          f(tl.temperatureK[i], 2),
          f(tl.rawIntensity[i], 4),
          f(tl.baseline[i], 4),
          f(tl.processedIntensity[i], 4),
        ].join(sep),
      );
    }
  }

  return locale === 'pt-BR'
    ? `\uFEFF${lines.join('\r\n')}\r\n`
    : `${lines.join('\r\n')}\r\n`;
}

/**
 * Gera CSV da deconvolução multi-pico no modo `spectrum`.
 */
export function buildLuminescenceDeconvolutionCsv(
  sampleName: string,
  result: LuminescenceResult,
  locale: CsvLocale = 'pt-BR',
): string | null {
  const deconv = result.spectrum?.deconvolution;
  if (!deconv) return null;

  const sep = locale === 'pt-BR' ? ';' : ',';
  const meta = buildLuminescenceCsvMetadataHeader(sampleName, result, locale);
  const f = (v: number, d = 5) => fmtLocale(v, d, locale);
  const peakCols = deconv.components.map((_, i) => `band_${i + 1}`);
  const lines = [
    ...meta,
    ['wavelength_nm', 'experimental', 'fit_envelope', 'residual', ...peakCols].join(sep),
  ];

  for (let i = 0; i < deconv.wavelengthNm.length; i += 1) {
    lines.push(
      [
        f(deconv.wavelengthNm[i], 3),
        f(deconv.experimental[i], 6),
        f(deconv.fittedEnvelope[i], 6),
        f(deconv.residuals[i], 6),
        ...deconv.components.map((c) => f(c.curve[i], 6)),
      ].join(sep),
    );
  }

  return locale === 'pt-BR'
    ? `\uFEFF${lines.join('\r\n')}\r\n`
    : `${lines.join('\r\n')}\r\n`;
}

/**
 * Gera parágrafo técnico pronto para a seção de Materiais e Métodos (em português)
 * adaptado ao modo de análise ativo.
 */
export function buildLuminescenceMaterialsMethodsText(
  sampleName: string,
  result: LuminescenceResult,
): string {
  const p = result.resolvedParams;
  const sentences: string[] = [];

  if (result.mode === 'spectrum' && result.spectrum) {
    const sp = result.spectrum;
    const minWl = sp.wavelengthNm[0];
    const maxWl = sp.wavelengthNm[sp.wavelengthNm.length - 1];
    const typeLabel =
      sp.spectrumType === 'emission'
        ? 'emissão fotoluminescente (PL)'
        : 'excitação fotoluminescente (PLE)';
    const refWl =
      sp.spectrumType === 'emission' && p.excitationWavelengthNm !== null
        ? ` sob excitação em λ_exc = ${fmtPt(p.excitationWavelengthNm, 1)} nm`
        : sp.spectrumType === 'excitation' && p.emissionWavelengthNm !== null
          ? ` monitorando a emissão em λ_em = ${fmtPt(p.emissionWavelengthNm, 1)} nm`
          : '';

    sentences.push(
      `O espectro de ${typeLabel} da amostra "${sampleName}" foi processado no software PlotMat na faixa de ${fmtPt(minWl, 0)} a ${fmtPt(maxWl, 0)} nm${refWl}.`,
    );

    if (p.baselineMethod !== 'none') {
      sentences.push(
        `A linha de base foi corrigida pelo método ${BASELINE_LABEL[p.baselineMethod]}.`,
      );
    }
    if (p.smoothing.enabled) {
      sentences.push(
        `Aplicou-se suavização Savitzky–Golay (janela de ${p.smoothing.windowSize} pontos e polinômio de ordem ${p.smoothing.polyOrder}).`,
      );
    }
    if (sp.mainPeak) {
      sentences.push(
        `O máximo principal ocorreu em λ_máx = ${fmtPt(sp.mainPeak.wavelengthNm, 1)} nm (${fmtPt(sp.mainPeak.energyEv, 3)} eV) com largura à meia altura FWHM = ${fmtPt(sp.mainPeak.fwhmNm, 1)} nm (${fmtPt(sp.mainPeak.fwhmEv, 3)} eV).`,
      );
    }
    if (sp.stokesShift) {
      sentences.push(
        `O deslocamento de Stokes calculado foi Δλ = ${fmtPt(sp.stokesShift.deltaLambdaNm, 1)} nm (Δν̃ = ${fmtPt(sp.stokesShift.deltaWavenumberCm1, 0)} cm⁻¹; ΔE = ${fmtPt(sp.stokesShift.deltaEnergyEv, 3)} eV).`,
      );
    }
    if (sp.deconvolution) {
      const d = sp.deconvolution;
      sentences.push(
        `A deconvolução espectral na janela de ${fmtPt(d.fitMinNm, 0)} a ${fmtPt(d.fitMaxNm, 0)} nm foi ajustada por Levenberg–Marquardt com ${d.components.length} componente(s) ${PROFILE_LABEL[d.defaultProfile]} (R² = ${fmtPt(d.r2, 4)}, RMSE = ${fmtPt(d.rmse, 4)}).`,
      );
    }
    if (sp.cie1931) {
      const cctText =
        sp.cie1931.cctK !== null
          ? ` e temperatura de cor correlacionada CCT = ${fmtPt(sp.cie1931.cctK, 0)} K (McCamy, 1992)`
          : '';
      sentences.push(
        `As coordenadas cromáticas CIE 1931 2° obtidas na janela visível foram x = ${fmtPt(sp.cie1931.x, 4)} e y = ${fmtPt(sp.cie1931.y, 4)} (região ${sp.cie1931.colorRegionLabel.toLowerCase()}, pureza estimada de ${fmtPt(sp.cie1931.colorPurityPct, 1)}%)${cctText}.`,
      );
    }
  } else if (result.mode === 'quenching' && result.quenching) {
    const q = result.quenching;
    sentences.push(
      `A supressão de luminescência da amostra "${sampleName}" foi analisada no software PlotMat segundo a equação de Stern–Volmer (F₀/F = ${q.freeIntercept ? `${fmtPt(q.intercept, 3)} + ` : '1 + '}K_SV[Q]) sobre ${q.points.length} níveis de concentração do supressor em ${q.concentrationUnit}.`,
    );
    sentences.push(
      `A regressão linear por mínimos quadrados forneceu K_SV = ${fmtPt(q.ksv, 4)} ± ${fmtPt(q.ksvStandardError, 4)} ${q.concentrationUnit}⁻¹ (${q.ksvMolar.toExponential(2).replace('.', ',')} M⁻¹, R² = ${fmtPt(q.r2, 4)}).`,
    );
    if (q.tau0Ns !== null && q.kqMolarPerS !== null) {
      sentences.push(
        `Adotando o tempo de vida na ausência de supressor τ₀ = ${fmtPt(q.tau0Ns, 2)} ns, obteve-se constante bimolecular de supressão k_q = ${q.kqMolarPerS.toExponential(2).replace('.', ',')} M⁻¹s⁻¹.`,
      );
    }
    if (q.doubleLogFit) {
      sentences.push(
        `O ajuste logarítmico duplo log₁₀[(F₀ − F)/F] vs. log₁₀[Q] indicou número aparente de sítios de ligação n = ${fmtPt(q.doubleLogFit.bindingSitesN, 2)} e log₁₀(K_a) = ${fmtPt(q.doubleLogFit.logKa, 2)} (R² = ${fmtPt(q.doubleLogFit.r2, 4)}).`,
      );
    }
  } else if (result.mode === 'lifetime' && result.lifetime) {
    const lt = result.lifetime;
    sentences.push(
      `O decaimento de tempo de vida de luminescência da amostra "${sampleName}" foi ajustado no software PlotMat por regressão não linear de Levenberg–Marquardt na janela de ${fmtPt(lt.t0, 2)} a ${fmtPt(lt.tEnd, 2)} ${lt.timeUnit} utilizando modelo ${lt.model === 'bi' ? 'biexponencial' : 'monoexponencial'}.`,
    );
    if (lt.model === 'bi' && lt.tau2 !== null) {
      sentences.push(
        `As componentes recuperadas foram τ₁ = ${fmtPt(lt.tau1, 3)} ${lt.timeUnit} (f_amp = ${fmtPt(lt.f1AmpPct, 1)}%, f_int = ${fmtPt(lt.f1IntPct, 1)}%) e τ₂ = ${fmtPt(lt.tau2, 3)} ${lt.timeUnit} (f_amp = ${fmtPt(lt.f2AmpPct ?? 0, 1)}%, f_int = ${fmtPt(lt.f2IntPct ?? 0, 1)}%), resultando em tempo de vida médio ponderado por amplitude ⟨τ⟩_amp = ${fmtPt(lt.tauAvgAmp, 3)} ${lt.timeUnit} e por intensidade ⟨τ⟩_int = ${fmtPt(lt.tauAvgInt, 3)} ${lt.timeUnit} (R² = ${fmtPt(lt.r2, 4)}, RMSE = ${fmtPt(lt.rmse, 3)}).`,
      );
    } else {
      sentences.push(
        `O tempo de vida monoexponencial obtido foi τ₁ = ${fmtPt(lt.tau1, 3)} ${lt.timeUnit} (R² = ${fmtPt(lt.r2, 4)}, RMSE = ${fmtPt(lt.rmse, 3)}).`,
      );
    }
  } else if (result.mode === 'thermoluminescence' && result.thermoluminescence) {
    const tl = result.thermoluminescence;
    sentences.push(
      `A curva glow de termoluminescência da amostra "${sampleName}" (taxa de aquecimento β = ${fmtPt(tl.heatingRateKPerS, 2)} K/s) foi analisada no software PlotMat com conversão interna para temperatura absoluta (K)${p.tlBaselineMethod !== 'none' ? ` e subtração de fundo térmico (${BASELINE_LABEL[p.tlBaselineMethod]})` : ''}.`,
    );
    if (tl.mainPeak) {
      const mp = tl.mainPeak;
      sentences.push(
        `O pico glow principal em T_m = ${fmtPt(mp.tmC, 1)} °C (${fmtPt(mp.tmK, 1)} K) apresentou fator geométrico de simetria μ_g = ${fmtPt(mp.symmetryFactorMuG, 3)} (${mp.kineticOrderLabel}), fornecendo energia de ativação E_a = ${fmtPt(mp.eaChenMeanEv, 3)} eV pelo método de forma de pico de Chen (1969) (referência de Urbach: ${fmtPt(mp.eaUrbachEv, 3)} eV).`,
      );
    }
  }

  return sentences.join(' ');
}

/**
 * Tabela detalhada adaptada ao modo ativo (para Word/Excel TSV e LaTeX booktabs).
 */
export function buildLuminescenceDetailsTableData(
  sampleName: string,
  result: LuminescenceResult,
): ScientificTableData {
  if (result.mode === 'spectrum' && result.spectrum) {
    const sp = result.spectrum;
    const rows = sp.peaks.map((pk, idx) => [
      String(idx + 1),
      fmtPt(pk.wavelengthNm, 1),
      fmtPt(pk.energyEv, 3),
      fmtPt(pk.intensity, result.resolvedParams.normalization === 'none' ? 2 : 4),
      fmtPt(pk.relativeIntensityPct, 1),
      fmtPt(pk.fwhmNm, 1),
      fmtPt(pk.fwhmEv, 3),
      pk.suggestedFluorophores[0]?.name ?? '—',
    ]);
    return {
      caption: `Picos de luminescência detectados — ${sampleName}`,
      label: 'tab:lum-picos',
      headers: [
        '#',
        'λ_máx (nm)',
        'E (eV)',
        'Intensidade',
        'Rel. (%)',
        'FWHM (nm)',
        'FWHM (eV)',
        'Referência provável',
      ],
      alignments: ['r', 'r', 'r', 'r', 'r', 'r', 'r', 'l'],
      rows,
      notes: [
        sp.stokesShift
          ? `Deslocamento de Stokes: Δλ = ${fmtPt(sp.stokesShift.deltaLambdaNm, 1)} nm; Δν̃ = ${fmtPt(sp.stokesShift.deltaWavenumberCm1, 0)} cm⁻¹; ΔE = ${fmtPt(sp.stokesShift.deltaEnergyEv, 3)} eV.`
          : 'Informe λ_exc (ou λ_em) para o cálculo do deslocamento de Stokes.',
      ],
    };
  }

  if (result.mode === 'quenching' && result.quenching) {
    const q = result.quenching;
    const rows = q.points.map((pt, idx) => [
      String(idx + 1),
      fmtPt(pt.concentration, 3),
      fmtPt(pt.intensity, 2),
      fmtPt(pt.f0OverF, 4),
      fmtPt(pt.predictedF0OverF, 4),
      fmtPt(pt.residual, 4),
    ]);
    return {
      caption: `Dados e ajuste de Stern–Volmer — ${sampleName}`,
      label: 'tab:lum-stern-volmer',
      headers: [
        '#',
        `[Q] (${q.concentrationUnit})`,
        'F',
        'F₀/F (exp.)',
        'F₀/F (ajuste)',
        'Resíduo',
      ],
      alignments: ['r', 'r', 'r', 'r', 'r', 'r'],
      rows,
      notes: [
        `K_SV = ${fmtPt(q.ksv, 4)} ± ${fmtPt(q.ksvStandardError, 4)} ${q.concentrationUnit}⁻¹ (${q.ksvMolar.toExponential(2).replace('.', ',')} M⁻¹); R² = ${fmtPt(q.r2, 4)}.`,
      ],
    };
  }

  if (result.mode === 'lifetime' && result.lifetime) {
    const lt = result.lifetime;
    const rows: string[][] = [
      ['Linha de base', 'y₀', fmtPt(lt.y0, 3), 'u.a.'],
      ['Amplitude 1', 'A₁', fmtPt(lt.a1, 3), 'u.a.'],
      ['Tempo de vida 1', 'τ₁', fmtPt(lt.tau1, 4), lt.timeUnit],
      ['Fração por amplitude 1', 'f₁,amp', fmtPt(lt.f1AmpPct, 1), '%'],
      ['Fração por intensidade 1', 'f₁,int', fmtPt(lt.f1IntPct, 1), '%'],
    ];
    if (lt.model === 'bi' && lt.a2 !== null && lt.tau2 !== null) {
      rows.push(
        ['Amplitude 2', 'A₂', fmtPt(lt.a2, 3), 'u.a.'],
        ['Tempo de vida 2', 'τ₂', fmtPt(lt.tau2, 4), lt.timeUnit],
        ['Fração por amplitude 2', 'f₂,amp', fmtPt(lt.f2AmpPct ?? 0, 1), '%'],
        ['Fração por intensidade 2', 'f₂,int', fmtPt(lt.f2IntPct ?? 0, 1), '%'],
        ['Tempo médio (amplitude)', '⟨τ⟩_amp', fmtPt(lt.tauAvgAmp, 4), lt.timeUnit],
        ['Tempo médio (intensidade)', '⟨τ⟩_int', fmtPt(lt.tauAvgInt, 4), lt.timeUnit],
      );
    }
    rows.push(
      ['Coeficiente de determinação', 'R²', fmtPt(lt.r2, 5), '—'],
      ['Erro quadrático médio', 'RMSE', fmtPt(lt.rmse, 4), 'u.a.'],
    );
    return {
      caption: `Parâmetros do ajuste de tempo de vida — ${sampleName}`,
      label: 'tab:lum-lifetime',
      headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
      alignments: ['l', 'c', 'r', 'l'],
      rows,
      notes: [`Janela de decaimento: ${fmtPt(lt.t0, 2)}–${fmtPt(lt.tEnd, 2)} ${lt.timeUnit}.`],
    };
  }

  // Thermoluminescence
  const tl = result.thermoluminescence;
  const rows = (tl?.peaks ?? []).map((pk, idx) => [
    String(idx + 1),
    fmtPt(pk.tmC, 1),
    fmtPt(pk.tmK, 1),
    fmtPt(pk.omegaK, 1),
    fmtPt(pk.symmetryFactorMuG, 3),
    pk.kineticOrderLabel,
    fmtPt(pk.eaChenMeanEv, 3),
    fmtPt(pk.eaUrbachEv, 3),
  ]);
  return {
    caption: `Parâmetros cinéticos de Termoluminescência (Chen, 1969) — ${sampleName}`,
    label: 'tab:lum-tl',
    headers: [
      '#',
      'T_m (°C)',
      'T_m (K)',
      'ω (K)',
      'μ_g',
      'Ordem cinética',
      'E_a Chen (eV)',
      'E_a Urbach (eV)',
    ],
    alignments: ['r', 'r', 'r', 'r', 'r', 'l', 'r', 'r'],
    rows,
    notes: [
      `Taxa de aquecimento β = ${fmtPt(tl?.heatingRateKPerS ?? 1, 2)} K/s; E_a Chen reportada como média das estimativas por τ, δ e ω.`,
    ],
  };
}

/**
 * Tabela de componentes da deconvolução multi-pico (modo `spectrum`).
 */
export function buildLuminescenceDeconvolutionTableData(
  sampleName: string,
  result: LuminescenceResult,
): ScientificTableData {
  const deconv = result.spectrum?.deconvolution;
  const rows = (deconv?.components ?? []).map((c, idx) => [
    String(idx + 1),
    c.label,
    fmtPt(c.centerNm, 1),
    fmtPt(c.energyEv, 3),
    fmtPt(c.amplitude, 2),
    fmtPt(c.fwhmNm, 1),
    fmtPt(c.area, 1),
    fmtPt(c.areaFractionPct, 1),
    fmtPt(c.eta, 2),
  ]);
  return {
    caption: `Componentes da deconvolução de luminescência — ${sampleName}`,
    label: 'tab:lum-deconvolucao',
    headers: [
      '#',
      'Componente',
      'Centro (nm)',
      'E (eV)',
      'Amplitude',
      'FWHM (nm)',
      'Área analítica',
      '% Área',
      'η',
    ],
    alignments: ['r', 'l', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes: deconv
      ? [
          `Janela: ${fmtPt(deconv.fitMinNm, 0)}–${fmtPt(deconv.fitMaxNm, 0)} nm; R² = ${fmtPt(deconv.r2, 4)}; R²_aj = ${fmtPt(deconv.r2Adjusted, 4)}; RMSE = ${fmtPt(deconv.rmse, 4)}.`,
        ]
      : [],
  };
}
