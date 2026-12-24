import type { XyFitInput, XyFitParams } from './schema.ts';

/** Preset calibrado de exemplo para o módulo Ajuste Geral XY & Incerteza — ISO GUM. */
export interface XyFitSamplePreset {
  id: string;
  name: string;
  description: string;
  input: XyFitInput;
  params: XyFitParams;
}

/**
 * 4 presets calibrados cobrindo Regressão Linear WLS, Quadrática WLS,
 * Balanço ISO GUM (JCGM 100:2008) e Propagação Analítica de Incertezas.
 */
export const XYFIT_SAMPLE_PRESETS: readonly XyFitSamplePreset[] = [
  {
    id: 'xyfit-load-cell-wls-linear',
    name: 'Calibração de Célula de Carga — Regressão Linear Ponderada (WLS)',
    description:
      'Curva de calibração de célula de carga (sinal em mV vs. força em N) com incertezas heteroscedásticas σ_y. Gabarito: a ≈ 0,333 ± 0,418 mV, b ≈ 2,4940 ± 0,0131 mV/N, χ²_red ≈ 0,964.',
    input: {
      sampleName: 'Célula de Carga 100 N (WLS Linear)',
      x: [10, 20, 30, 40, 50, 60, 70, 80],
      y: [25.47, 49.72, 75.57, 99.62, 125.82, 149.17, 176.42, 198.42],
      sigmaY: [0.4, 0.45, 0.5, 0.6, 0.8, 1.1, 1.5, 2.0],
    },
    params: {
      mode: 'regression',
      model: 'linear',
      weighting: 'sigma_y',
      confidenceLevel: 0.95,
      xLabel: 'Força',
      xUnit: 'N',
      yLabel: 'Sinal de Saída',
      yUnit: 'mV',
    },
  },
  {
    id: 'xyfit-head-loss-wls-poly2',
    name: 'Ajuste Quadrático Ponderado — Perda de Carga vs. Vazão',
    description:
      'Curva hidráulica de perda de carga (kPa) em função da vazão (L/min) ajustada por polinômio de 2º grau ponderado. Gabarito: c0 ≈ 1,582, c1 ≈ 0,732, c2 ≈ 0,361, χ²_red ≈ 0,881.',
    input: {
      sampleName: 'Perda de Carga vs. Vazão (WLS Quadrático)',
      x: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      y: [1.68, 2.43, 4.75, 6.87, 10.6, 13.9, 19.3, 23.93, 30.72],
      sigmaY: [0.25, 0.25, 0.3, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55],
    },
    params: {
      mode: 'regression',
      model: 'poly2',
      weighting: 'sigma_y',
      confidenceLevel: 0.95,
      xLabel: 'Vazão',
      xUnit: 'L/min',
      yLabel: 'Perda de Carga',
      yUnit: 'kPa',
    },
  },
  {
    id: 'xyfit-gum-caliper-diameter',
    name: 'Balanço ISO GUM — Diâmetro com Paquímetro Digital',
    description:
      'Avaliação completa JCGM 100:2008 com 10 leituras repetidas (Tipo A), resolução retangular (0,005 mm) e certificado de calibração normal (U = 0,020 mm, k = 2). Gabarito: d̄ = 12,435 mm, u_c = 0,01155 mm, ν_eff ≈ 256, U(95,45%) ≈ 0,0232 mm.',
    input: {
      sampleName: 'Diâmetro com Paquímetro Digital (ISO GUM)',
    },
    params: {
      mode: 'gum_budget',
      measurandName: 'Diâmetro',
      measurandSymbol: 'd',
      unit: 'mm',
      readings: [
        12.42, 12.45, 12.41, 12.44, 12.43, 12.46, 12.42, 12.44, 12.43, 12.45,
      ],
      typeBSources: [
        {
          id: 'resolution',
          name: 'Resolução do paquímetro (0,01 mm)',
          distribution: 'rectangular',
          halfWidthOrU: 0.005,
          dof: null,
        },
        {
          id: 'certificate',
          name: 'Certificado de calibração',
          distribution: 'normal',
          halfWidthOrU: 0.02,
          divisorK: 2,
          dof: null,
        },
      ],
      confidenceLevel: 0.9545,
    },
  },
  {
    id: 'xyfit-propagation-cylinder-density',
    name: 'Propagação ISO GUM — Densidade de Cilindro Metálico',
    description:
      'Propagação analítica exata para ρ = (4/π)·m·d⁻²·h⁻¹ a partir de massa, diâmetro e altura. Gabarito: ρ = 7,8101 ± 0,0168 g/cm³ (U_{k=2} ≈ 0,0336 g/cm³).',
    input: {
      sampleName: 'Densidade de Cilindro Metálico (Propagação GUM)',
    },
    params: {
      mode: 'propagation',
      formulaType: 'power_product',
      outputName: 'Densidade',
      outputSymbol: 'ρ',
      outputUnit: 'g/cm³',
      constantK: 4 / Math.PI,
      variables: [
        {
          id: 'mass',
          symbol: 'm',
          name: 'Massa',
          value: 25.42,
          standardUncertainty: 0.015,
          coefficientOrPower: 1,
          dof: null,
          unit: 'g',
        },
        {
          id: 'diameter',
          symbol: 'd',
          name: 'Diâmetro',
          value: 1.2435,
          standardUncertainty: 0.0012,
          coefficientOrPower: -2,
          dof: null,
          unit: 'cm',
        },
        {
          id: 'height',
          symbol: 'h',
          name: 'Altura',
          value: 2.68,
          standardUncertainty: 0.002,
          coefficientOrPower: -1,
          dof: null,
          unit: 'cm',
        },
      ],
      confidenceLevel: 0.9545,
    },
  },
];
