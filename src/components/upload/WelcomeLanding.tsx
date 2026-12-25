import { ArrowRight, FileSpreadsheet, ShieldCheck, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { SCIENTIFIC_FILE_ACCEPT } from '../../core/parser/index.ts';
import {
  ELECTROMAG_SAMPLE_PRESETS,
  type ElectromagSamplePreset,
} from '../../modules/electromag/index.ts';
import {
  ELECTROCHEM_SAMPLE_PRESETS,
  type ElectrochemSamplePreset,
} from '../../modules/electrochem/index.ts';
import {
  EPR_SAMPLE_PRESETS,
  type EprSamplePreset,
} from '../../modules/epr/index.ts';
import {
  FTIR_SAMPLE_PRESETS,
  type FtirSamplePreset,
} from '../../modules/ftir/index.ts';
import {
  LUMINESCENCE_SAMPLE_PRESETS,
  type LuminescenceSamplePreset,
} from '../../modules/luminescence/index.ts';
import {
  RAMAN_SAMPLE_PRESETS,
  type RamanSamplePreset,
} from '../../modules/raman/index.ts';
import {
  RHEOLOGY_SAMPLE_PRESETS,
  type RheologySamplePreset,
} from '../../modules/rheology/index.ts';
import {
  KINETICS_SAMPLE_PRESETS,
  THERMAL_SAMPLE_PRESETS,
  type KineticsSamplePreset,
  type ThermalSamplePreset,
} from '../../modules/thermal/index.ts';
import {
  TMADTA_SAMPLE_PRESETS,
  type TmaDtaSamplePreset,
} from '../../modules/tmadta/index.ts';
import {
  TRIBOLOGY_SAMPLE_PRESETS,
  type TribologySamplePreset,
} from '../../modules/tribology/index.ts';
import {
  UVVIS_SAMPLE_PRESETS,
  type UvVisSamplePreset,
} from '../../modules/uvvis/index.ts';
import {
  VISCOMETRY_SAMPLE_PRESETS,
  type ViscometrySamplePreset,
} from '../../modules/viscometry/index.ts';
import {
  XRD_SAMPLE_PRESETS,
  type XrdSamplePreset,
} from '../../modules/xrd/index.ts';
import {
  MECHTESTS_SAMPLE_PRESETS,
  type MechTestsSamplePreset,
} from '../../modules/mechtests/index.ts';
import {
  XYFIT_SAMPLE_PRESETS,
  type XyFitSamplePreset,
} from '../../modules/xyfit/index.ts';
import { SAMPLE_DATASETS, type SampleDatasetPreset } from './sampleDatasets.ts';

export interface WelcomeLandingProps {
  techniqueId?: string;
  onFilesSelected: (files: File[]) => void;
  onSelectSample: (preset: SampleDatasetPreset) => void;
  onSelectUvVisSample?: (preset: UvVisSamplePreset) => void;
  onSelectUvVisBatch?: () => void;
  onSelectXrdSample?: (preset: XrdSamplePreset) => void;
  onSelectXrdBatch?: () => void;
  onSelectFtirSample?: (preset: FtirSamplePreset) => void;
  onSelectFtirBatch?: () => void;
  onSelectRamanSample?: (preset: RamanSamplePreset) => void;
  onSelectRamanBatch?: () => void;
  onSelectThermalSample?: (preset: ThermalSamplePreset) => void;
  onSelectThermalKineticsSample?: (preset: KineticsSamplePreset) => void;
  onSelectLuminescenceSample?: (preset: LuminescenceSamplePreset) => void;
  onSelectTmaDtaSample?: (preset: TmaDtaSamplePreset) => void;
  onSelectRheologySample?: (preset: RheologySamplePreset) => void;
  onSelectViscometrySample?: (preset: ViscometrySamplePreset) => void;
  onSelectEprSample?: (preset: EprSamplePreset) => void;
  onSelectTribologySample?: (preset: TribologySamplePreset) => void;
  onSelectXyFitSample?: (preset: XyFitSamplePreset) => void;
  onSelectMechTestsSample?: (preset: MechTestsSamplePreset) => void;
  onSelectElectromagSample?: (preset: ElectromagSamplePreset) => void;
  onSelectElectrochemSample?: (preset: ElectrochemSamplePreset) => void;
}

/**
 * Estado inicial limpo e centralizado quando nenhum arquivo foi carregado ainda.
 */
export function WelcomeLanding({
  techniqueId = 'tensile',
  onFilesSelected,
  onSelectSample,
  onSelectUvVisSample,
  onSelectUvVisBatch,
  onSelectXrdSample,
  onSelectXrdBatch,
  onSelectFtirSample,
  onSelectFtirBatch,
  onSelectRamanSample,
  onSelectRamanBatch,
  onSelectThermalSample,
  onSelectThermalKineticsSample,
  onSelectLuminescenceSample,
  onSelectTmaDtaSample,
  onSelectRheologySample,
  onSelectViscometrySample,
  onSelectEprSample,
  onSelectTribologySample,
  onSelectXyFitSample,
  onSelectMechTestsSample,
  onSelectElectromagSample,
  onSelectElectrochemSample,
}: WelcomeLandingProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const isUvVis = techniqueId === 'uvvis';
  const isXrd = techniqueId === 'xrd';
  const isFtir = techniqueId === 'ftir';
  const isRaman = techniqueId === 'raman';
  const isThermal = techniqueId === 'thermal';
  const isLuminescence = techniqueId === 'luminescence';
  const isTmaDta = techniqueId === 'tmadta';
  const isRheology = techniqueId === 'rheology';
  const isViscometry = techniqueId === 'viscometry';
  const isEpr = techniqueId === 'epr';
  const isTribology = techniqueId === 'tribology';
  const isXyFit = techniqueId === 'xyfit';
  const isMechTests = techniqueId === 'mechtests';
  const isElectromag = techniqueId === 'electromag';
  const isElectrochem = techniqueId === 'electrochem';

  const handleFileList = (fileList: FileList | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    onFilesSelected(Array.from(fileList));
  };

  return (
    <div className="mx-auto max-w-4xl pt-0 pb-6">
      <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-1 flex items-baseline gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-sky-400">
                PlotMat
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Caracterização de Materiais
              </span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {isUvVis
                ? 'Carregar espectro UV-Vis / Tauc Plot'
                : isXrd
                  ? 'Carregar difratograma de Raios X (DRX)'
                  : isFtir
                    ? 'Carregar espectro no Infravermelho (FTIR)'
                    : isRaman
                      ? 'Carregar espectro de Espectroscopia Raman'
                      : isThermal
                        ? 'Carregar curva de Análise Térmica (TGA / DSC)'
                        : isLuminescence
                          ? 'Carregar dados de Espectroscopia de Luminescência'
                          : isTmaDta
                            ? 'Carregar curva de TMA / Dilatometria ou DTA'
                            : isRheology
                              ? 'Carregar ensaio de Reologia (Fluxo ou Oscilatório)'
                              : isViscometry
                                ? 'Carregar ensaio de Viscosimetria (Copo Ford · ASTM D1200)'
                                : isEpr
                                  ? 'Carregar espectro de Ressonância Paramagnética Eletrônica (CW-EPR / RPE)'
                                  : isTribology
                                    ? 'Carregar ensaio de Tribologia & Usinagem (ASTM G99 · ISO 3685)'
                                    : isXyFit
                                      ? 'Ajuste Geral XY (OLS / WLS) & Incerteza — ISO GUM'
                                      : isMechTests
                                        ? 'Ensaios Mecânicos Complementares (Fadiga S–N · Charpy · Dureza)'
                                        : isElectromag
                                          ? 'Propriedades Elétricas & Magnéticas (I–V · Arrhenius · Histerese M–H)'
                                          : isElectrochem
                                            ? 'Corrosão & Eletroquímica (Tafel · Passivação & Pite · EIS Randles-CPE)'
                                            : 'Carregar ensaio experimental'}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isUvVis
                ? 'Importe espectros de absorbância, transmitância (%T) ou refletância difusa (%R) de equipamentos Shimadzu, Cary, PerkinElmer, OceanView ou planilhas.'
                : isXrd
                  ? 'Importe arquivos .csv, .txt, .xy ou .dat (2θ × Intensidade) de difratômetros Rigaku, Bruker, PANalytical, Shimadzu ou planilhas.'
                  : isFtir
                    ? 'Importe espectros em %T ou Absorbância (.csv, .txt, .dpt, .xy, .dat, .jdx) de espectrômetros Bruker OPUS, PerkinElmer, Shimadzu, Thermo Nicolet ou planilhas.'
                    : isRaman
                      ? 'Importe espectros Raman (Deslocamento Raman em cm⁻¹ × Intensidade) em .csv, .txt, .xy, .dat ou .jdx de espectrômetros Renishaw, Horiba, WITec, Bruker ou planilhas.'
                      : isThermal
                        ? 'Importe termogramas TGA (Temperatura × Massa em % ou mg) ou DSC (Temperatura × Fluxo de Calor em W/g, mW/mg ou mW) em .csv, .txt, .dat ou .xy.'
                        : isLuminescence
                          ? 'Importe espectros de emissão/excitação (λ × Intensidade), curvas de supressão Stern–Volmer ([Q] × F), decaimento de tempo de vida (t × I) ou curvas glow de termoluminescência (T × TL).'
                          : isTmaDta
                            ? 'Importe curvas de dilatometria/TMA (Temperatura × ΔL em µm/mm ou ΔL/L₀ em %/ppm) ou termogramas DTA (Temperatura × ΔT em °C, µV ou mV) para análise de CTE, T_g e eventos endo/exo.'
                            : isRheology
                              ? 'Importe curvas de fluxo/viscosidade (γ̇ × τ ou η) ou ensaios oscilatórios (ω, f, γ ou τ × G′ × G″) de reômetros Anton Paar, TA Instruments, Malvern, Haake ou planilhas.'
                              : isViscometry
                                ? 'Importe arquivos CSV do aplicativo de viscosímetro (12 colunas com separação automática de lotes/orifícios) ou planilhas simples (Temperatura × Viscosidade ou Tempo de Escoamento) para auditoria ASTM D1200 e Arrhenius.'
                                : isEpr
                                  ? 'Importe espectros CW-EPR (Campo Magnético em mT, G ou T × 1ª Derivada dχ″/dB ou Absorção χ″) de espectrômetros Bruker EMX/ELEXSYS, JEOL, Magnettech ou planilhas.'
                                  : isTribology
                                    ? 'Importe curvas de atrito pino-sobre-disco (Distância/Tempo × μ ou F_t — ASTM G99), dados de vida de ferramenta de Taylor (V_c × T — ISO 3685) ou curvas de desgaste de flanco V_B(t).'
                                    : isXyFit
                                      ? 'Importe tabelas CSV/TXT com colunas X, Y e incertezas opcionais σ_y e σ_x para regressão ponderada (OLS/WLS), ou selecione um dos 4 exemplos calibrados de Ajuste XY, Balanço ISO GUM (JCGM 100:2008) e Propagação Analítica.'
                                      : isMechTests
                                        ? 'Importe dados de fadiga S–N (Tensão × Ciclos — ASTM E739), impacto Charpy (Temperatura × Energia — ASTM E23) ou perfil de microdureza (Distância × Dureza — ISO 2639 / ASTM E140), ou carregue um dos 3 exemplos calibrados.'
                                        : isElectromag
                                          ? 'Importe curvas corrente–tensão I–V (Ôhmico / Varistor), condutividade elétrica Arrhenius (T × σ) ou laços de histerese magnética M–H / B–H preservando a ordem sequencial, ou carregue um dos 4 exemplos calibrados.'
                                          : isElectrochem
                                            ? 'Importe curvas de polarização potenciodinâmica (Tafel ASTM G102 e Passivação/Pite ASTM G61) ou espectros de impedância eletroquímica EIS (Frequência × Z′ × Z″), ou carregue um dos 3 exemplos calibrados.'
                                            : 'Importe arquivos de equipamentos laboratoriais (EMIC, Instron, Shimadzu, Cary, OceanView) ou planilhas.'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Processamento 100% local
          </span>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFileList(e.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-all ${
            isDragging
              ? 'border-blue-500 bg-blue-50/70 dark:border-sky-400 dark:bg-sky-950/30'
              : 'border-slate-300 bg-slate-50/80 hover:border-blue-400 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-[#1A2234]/60 dark:hover:border-sky-500/70 dark:hover:bg-[#1A2234]'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-[#111827]">
            <Upload className="h-5 w-5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            Arraste um ou mais arquivos de dados aqui, ou clique para selecionar
          </p>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            CSV, TXT, TSV, DAT, ASC, XY, SP, JCAMP-DX (.jdx/.dx) e Excel (.xlsx/.xls) · UTF-8, UTF-16 ou Windows-1252
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={SCIENTIFIC_FILE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              handleFileList(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Ou carregue um conjunto de dados de exemplo
            </span>
          </div>

          <div
            className={`grid grid-cols-1 gap-3 ${
              isUvVis ||
              isXrd ||
              isFtir ||
              isRaman ||
              isLuminescence ||
              isTribology ||
              isMechTests ||
              isElectrochem
                ? 'md:grid-cols-3'
                : 'md:grid-cols-2'
            }`}
          >
            {isElectrochem ? (
              <>
                {ELECTROCHEM_SAMPLE_PRESETS.map((preset) => {
                  const badges =
                    preset.mode === 'tafel'
                      ? ['ASTM G102', 'i_corr ≈ 25 µA/cm²', 'CR ≈ 0,285 mm/ano']
                      : preset.mode === 'pitting'
                        ? ['ASTM G61', 'E_pit ≈ +0,321 V', 'i_pass ≈ 2,1 µA/cm²']
                        : ['ASTM G106', 'R_ct = 850 Ω·cm²', 'n = 0,88'];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectElectrochemSample?.(preset)}
                      className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                            <FileSpreadsheet
                              className="h-4 w-4 text-blue-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            {preset.name}
                          </span>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {preset.description}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {badges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </>
            ) : isElectromag ? (
              <>
                {ELECTROMAG_SAMPLE_PRESETS.map((preset) => {
                  const badges =
                    preset.params.mode === 'iv_curve'
                      ? preset.params.ivModel === 'varistor'
                        ? ['IEEE C62.11', 'α = 25,0', 'V_1mA = 180 V']
                        : ['ASTM F43 / B193', 'R ≈ 12,51 Ω', 'σ ≈ 0,400 S/cm']
                      : preset.params.mode === 'arrhenius_cond'
                        ? ['Arrhenius σ·T', 'E_a = 0,850 eV', '81,99 kJ/mol']
                        : ['ASTM A773', 'M_s = 80 emu/g', 'H_c = 250 Oe'];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectElectromagSample?.(preset)}
                      className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                            <FileSpreadsheet
                              className="h-4 w-4 text-blue-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            {preset.name}
                          </span>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {preset.description}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {badges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </>
            ) : isMechTests ? (
              <>
                {MECHTESTS_SAMPLE_PRESETS.map((preset) => {
                  const badges =
                    preset.mode === 'fatigue_sn'
                      ? ['ASTM E739', 'Basquin b = −0,118', '12 falhas + 2 RO']
                      : preset.mode === 'charpy_dbtt'
                        ? ['ASTM E23', 'DBTT ≈ −10,1 °C', 'T_27J ≈ −31,6 °C']
                        : ['ISO 2639', 'CHD_550 = 0,85 mm', 'ASTM E140'];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectMechTestsSample?.(preset)}
                      className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                            <FileSpreadsheet
                              className="h-4 w-4 text-blue-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            {preset.name}
                          </span>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {preset.description}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {badges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </>
            ) : isXyFit ? (
              <>
                {XYFIT_SAMPLE_PRESETS.map((preset) => {
                  const badges =
                    preset.params.mode === 'regression'
                      ? preset.params.model === 'poly2'
                        ? ['WLS Quadrático', 'χ²_red ≈ 0,88', 'Resíduos z_i']
                        : ['WLS Linear', 'χ²_red ≈ 0,96', 'R²w ≈ 0,9998']
                      : preset.params.mode === 'gum_budget'
                        ? ['JCGM 100:2008', 'Tipo A + B', 'ν_eff ≈ 256']
                        : ['ISO GUM', '∂Y/∂Xᵢ', 'ρ = 7,81 g/cm³'];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectXyFitSample?.(preset)}
                      className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                            <FileSpreadsheet
                              className="h-4 w-4 text-blue-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            {preset.name}
                          </span>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {preset.description}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {badges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </>
            ) : isTribology ? (
              <>
                {TRIBOLOGY_SAMPLE_PRESETS.map((preset) => {
                  const badges =
                    preset.params.mode === 'friction_wear'
                      ? ['ASTM G99', 'μ ≈ 0,58', 'Archard k']
                      : preset.params.mode === 'taylor_life'
                        ? ['ISO 3685', 'Taylor n = 0,25', 'V₆₀ ≈ 144 m/min']
                        : ['ISO 3685', 'V_B = 0,30 mm', 'T ≈ 24 min'];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectTribologySample?.(preset)}
                      className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                            <FileSpreadsheet
                              className="h-4 w-4 text-blue-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            {preset.name}
                          </span>
                          <ArrowRight
                            className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {preset.description}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {badges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </>
            ) : isEpr ? (
              <>
                {EPR_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectEprSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </>
            ) : isViscometry ? (
              <>
                {VISCOMETRY_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectViscometrySample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </>
            ) : isRheology ? (
              <>
                {RHEOLOGY_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectRheologySample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </>
            ) : isTmaDta ? (
              <>
                {TMADTA_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectTmaDtaSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </>
            ) : isLuminescence ? (
              <>
                {LUMINESCENCE_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectLuminescenceSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </>
            ) : isRaman ? (
              <>
                {RAMAN_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectRamanSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => onSelectRamanBatch?.()}
                  className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs md:col-span-3 dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                        <FileSpreadsheet
                          className="h-4 w-4 text-blue-600 dark:text-sky-400"
                          aria-hidden="true"
                        />
                        Lote comparativo: Carbonos (Grafeno · rGO · GO)
                      </span>
                      <ArrowRight
                        className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      Três espectros de carbono sp² com evolução de defeitos (bandas D, G e 2D), fundo de fluorescência e comparação da razão I_D/I_G.
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {['3 amostras', 'Empilhado / Sobreposto', 'Razão I_D/I_G'].map(
                      (badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ),
                    )}
                  </div>
                </button>
              </>
            ) : isThermal ? (
              <>
                {THERMAL_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectThermalSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
                {KINETICS_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectThermalKineticsSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-blue-200/70 bg-blue-50/40 p-4 text-left transition-all hover:border-blue-500/70 hover:bg-white hover:shadow-xs dark:border-sky-900/60 dark:bg-sky-950/20 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="rounded border border-blue-200 bg-white px-2 py-0.5 text-xs font-semibold text-blue-700 dark:border-sky-800 dark:bg-[#111827] dark:text-sky-300">
                        Cinética Térmica
                      </span>
                      <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300">
                        {preset.mode === 'kissinger'
                          ? 'Kissinger · ASTM E698'
                          : preset.mode === 'isoconversional'
                            ? 'OFW · ASTM E1641 / KAS'
                            : 'Avrami / JMAK'}
                      </span>
                    </div>
                  </button>
                ))}
              </>
            ) : isFtir ? (
              <>
                {FTIR_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectFtirSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => onSelectFtirBatch?.()}
                  className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                        <FileSpreadsheet
                          className="h-4 w-4 text-blue-600 dark:text-sky-400"
                          aria-hidden="true"
                        />
                        Lote comparativo: Envelhecimento PE (0–72 h)
                      </span>
                      <ArrowRight
                        className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      Três espectros de polietileno oxidado (0, 24 e 72 h) com evolução do pico C=O (1715 cm⁻¹) e cálculo do Índice de Carbonila.
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {['3 amostras', 'Empilhado / Sobreposto', 'Índice de Carbonila'].map(
                      (badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ),
                    )}
                  </div>
                </button>
              </>
            ) : isXrd ? (
              <>
                {XRD_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectXrdSample?.(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.name}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => onSelectXrdBatch?.()}
                  className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                        <FileSpreadsheet
                          className="h-4 w-4 text-blue-600 dark:text-sky-400"
                          aria-hidden="true"
                        />
                        Lote comparativo: ZnO (300–700 °C)
                      </span>
                      <ArrowRight
                        className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      Três difratogramas com evolução de tamanho de cristalito (~15, 28 e 48 nm) para visualização sobreposta ou empilhada.
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {['3 amostras', 'Empilhado / Sobreposto', 'Scherrer + W-H'].map(
                      (badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ),
                    )}
                  </div>
                </button>
              </>
            ) : isUvVis ? (
              <>
                {UVVIS_SAMPLE_PRESETS.map((preset, idx) => {
                  const buttonTitle =
                    idx === 0
                      ? 'Carregar exemplo: ZnO (Band Gap)'
                      : 'Carregar exemplo: Solução / Pico λ_max';
                  const badges =
                    idx === 0
                      ? ['Absorbância', 'Tauc Direto', 'Eg ≈ 3,25 eV']
                      : ['Absorbância', 'Beer-Lambert', 'λ_max ≈ 525 nm'];

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectUvVisSample?.(preset)}
                      className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                            <FileSpreadsheet
                              className="h-4 w-4 text-blue-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            {buttonTitle}
                          </span>
                          <ArrowRight
                            className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {preset.description}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {badges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => onSelectUvVisBatch?.()}
                  className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                        <FileSpreadsheet
                          className="h-4 w-4 text-blue-600 dark:text-sky-400"
                          aria-hidden="true"
                        />
                        Carregar lote: 3 amostras de ZnO
                      </span>
                      <ArrowRight
                        className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      Três espectros de ZnO (400 °C, 500 °C e 600 °C) para sobreposição, normalização 0–1 e estatística de lote.
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {['3 réplicas', 'Normalização 0–1', 'Estatística n − 1'].map(
                      (badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ),
                    )}
                  </div>
                </button>
              </>
            ) : (
              SAMPLE_DATASETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectSample(preset)}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 text-left transition-all hover:border-blue-500/60 hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-sky-400/60 dark:hover:bg-[#1A2234]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                          <FileSpreadsheet
                            className="h-4 w-4 text-blue-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {preset.shortLabel}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {preset.badges.map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                  </button>
                )))}
          </div>
        </div>
      </div>
    </div>
  );
}
