import { evaluateRandlesCpe } from './compute.ts';
import type {
  EisPoint,
  ElectrochemMode,
  ElectrochemParams,
  PolarizationPoint,
} from './schema.ts';

/** Preset calibrado de exemplo para o módulo de Corrosão & Eletroquímica (`electrochem`). */
export interface ElectrochemSamplePreset {
  id: string;
  name: string;
  mode: ElectrochemMode;
  description: string;
  params: ElectrochemParams;
  tafelPoints?: PolarizationPoint[];
  pittingPoints?: PolarizationPoint[];
  eisPoints?: EisPoint[];
}

/**
 * Gera deterministicamente os 46 pontos da curva de polarização de Butler–Volmer
 * para Aço Carbono SAE 1020 em NaCl 3,5% ($E \in [-0{,}870; -0{,}420]\text{ V}$).
 */
function buildCarbonSteelTafelPoints(): PolarizationPoint[] {
  const eCorr = -0.62;
  const iCorr = 25.0; // uA/cm2
  const betaA = 0.065; // V/dec (65 mV/dec)
  const betaC = 0.12; // V/dec (120 mV/dec)
  const count = 46;
  const eStart = -0.87;
  const eEnd = -0.42;

  const points: PolarizationPoint[] = [];
  for (let k = 0; k < count; k++) {
    const eV = Number((eStart + (k / (count - 1)) * (eEnd - eStart)).toFixed(4));
    const eta = eV - eCorr;
    const iUa =
      iCorr * (Math.pow(10, eta / betaA) - Math.pow(10, -eta / betaC));
    points.push({
      potential: eV,
      currentDensity: Number(iUa.toPrecision(6)),
    });
  }
  return points;
}

/**
 * 25 pontos calibrados de polarização potenciodinâmica (ASTM G61)
 * para Aço Inox AISI 304 em NaCl 3,5%:
 * $E_{\text{corr}} \approx -0{,}250\text{ V}$, $i_{\text{pass}} \approx 2{,}1\ \mu\text{A/cm}^2$,
 * $E_{\text{pit}}(100\ \mu\text{A/cm}^2) \approx +0{,}321\text{ V}$ ($\Delta E_{\text{pass}} \approx 0{,}571\text{ V}$).
 */
const AISI_304_PITTING_POINTS: PolarizationPoint[] = [
  { potential: -0.45, currentDensity: -185.0 },
  { potential: -0.40, currentDensity: -72.0 },
  { potential: -0.35, currentDensity: -26.5 },
  { potential: -0.30, currentDensity: -8.4 },
  { potential: -0.27, currentDensity: -2.6 },
  { potential: -0.25, currentDensity: 0.0 },
  { potential: -0.22, currentDensity: 2.8 },
  { potential: -0.18, currentDensity: 4.5 },
  { potential: -0.14, currentDensity: 2.3 },
  { potential: -0.10, currentDensity: 2.1 },
  { potential: -0.05, currentDensity: 2.0 },
  { potential: 0.00, currentDensity: 1.95 },
  { potential: 0.05, currentDensity: 2.05 },
  { potential: 0.10, currentDensity: 2.1 },
  { potential: 0.15, currentDensity: 2.15 },
  { potential: 0.20, currentDensity: 2.25 },
  { potential: 0.24, currentDensity: 2.5 },
  { potential: 0.26, currentDensity: 3.1 },
  { potential: 0.28, currentDensity: 7.5 },
  { potential: 0.30, currentDensity: 35.0 },
  { potential: 0.33, currentDensity: 155.0 },
  { potential: 0.35, currentDensity: 420.0 },
  { potential: 0.37, currentDensity: 1150.0 },
  { potential: 0.40, currentDensity: 3200.0 },
  { potential: 0.42, currentDensity: 6500.0 },
];

/**
 * Gera deterministicamente 36 frequências log-espaçadas de 100 kHz a 0,05 Hz
 * para circuito de Randles–CPE:
 * $R_s = 25{,}0\ \Omega\cdot\text{cm}^2$, $R_{ct} = 850{,}0\ \Omega\cdot\text{cm}^2$,
 * $Q = 4{,}5 \times 10^{-5}\ \text{S}\cdot\text{s}^n/\text{cm}^2$, $n = 0{,}88$.
 */
function buildRandlesCpeEisPoints(): EisPoint[] {
  const rs = 25.0;
  const rct = 850.0;
  const q = 4.5e-5;
  const n = 0.88;
  const count = 36;
  const logFHigh = Math.log10(1e5); // 100 kHz
  const logFLow = Math.log10(0.05); // 0,05 Hz

  const points: EisPoint[] = [];
  for (let k = 0; k < count; k++) {
    const logF = logFHigh + (k / (count - 1)) * (logFLow - logFHigh);
    const freqHz = Number(Math.pow(10, logF).toPrecision(6));
    const omega = 2 * Math.PI * freqHz;
    const { zReal, zImag } = evaluateRandlesCpe(omega, rs, rct, q, n);
    points.push({
      freqHz,
      zReal: Number(zReal.toFixed(4)),
      zImag: Number(zImag.toFixed(4)),
    });
  }
  return points;
}

/** Coleção de presets calibrados do módulo `electrochem`. */
export const ELECTROCHEM_SAMPLE_PRESETS: ElectrochemSamplePreset[] = [
  {
    id: 'sae1020-nacl-tafel',
    name: 'Aço Carbono SAE 1020 em NaCl 3,5% — Tafel (ASTM G102)',
    mode: 'tafel',
    description:
      'Curva de polarização Butler–Volmer (46 pontos, −0,870 a −0,420 V vs. Ag/AgCl) para aço carbono (EW = 27,92 g/eq, ρ = 7,87 g/cm³). Gabarito: E_corr ≈ −0,620 V, i_corr ≈ 25 μA/cm², β_a ≈ 65 mV/dec, β_c ≈ 120 mV/dec, CR ≈ 0,285 mm/ano.',
    params: {
      mode: 'tafel',
      potentialUnit: 'V',
      currentUnit: 'uA/cm2',
      referenceElectrode: 'Ag/AgCl',
      cathodicWindowOffsetMv: [-220, -80],
      anodicWindowOffsetMv: [60, 160],
      equivalentWeight: 27.92,
      densityGcm3: 7.87,
    },
    tafelPoints: buildCarbonSteelTafelPoints(),
  },
  {
    id: 'aisi304-nacl-pitting',
    name: 'Aço Inox AISI 304 em NaCl 3,5% — Passivação e Pite (ASTM G61)',
    mode: 'pitting',
    description:
      'Polarização potenciodinâmica anódica (25 pontos, −0,45 a +0,42 V vs. Ag/AgCl) exibindo patamar passivo nítido (i_pass ≈ 2,1 μA/cm²) e ruptura por pite em E_pit ≈ +0,321 V (ΔE_pass ≈ 0,571 V).',
    params: {
      mode: 'pitting',
      potentialUnit: 'V',
      currentUnit: 'uA/cm2',
      referenceElectrode: 'Ag/AgCl',
      pittingThresholdUaCm2: 100,
      passiveWindowV: null,
    },
    pittingPoints: AISI_304_PITTING_POINTS.map((p) => ({ ...p })),
  },
  {
    id: 'coating-metal-eis-randles-cpe',
    name: 'Revestimento / Metal em Eletrólito — EIS Randles-CPE (Nyquist & Bode)',
    mode: 'eis_randles',
    description:
      'Espectro EIS (36 frequências de 100 kHz a 0,05 Hz) modelado por Randles–CPE com R_s = 25,0 Ω·cm², R_ct = 850,0 Ω·cm², Q = 4,5×10⁻⁵ S·sⁿ/cm², n = 0,88 (f_max ≈ 6,49 Hz, C_eff ≈ 28,8 μF/cm²).',
    params: {
      mode: 'eis_randles',
      impedanceUnit: 'Ohm*cm2',
      zImSignConvention: 'standard',
      useCpe: true,
    },
    eisPoints: buildRandlesCpeEisPoints(),
  },
];
