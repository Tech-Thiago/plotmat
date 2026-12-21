import {
  Check,
  Copy,
  Lock,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
  Wand2,
} from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import { useRamanWorkspaceBridge } from '../../hooks/useRamanWorkspace.ts';
import {
  buildRamanDeconvolutionTableData,
  buildSeedsFromDetectedPeaks,
  type RamanDeconvolutionBaselineMode,
  type RamanDeconvolutionPeakSeed,
  type RamanPeakProfile,
  type RamanResult,
  type ResolvedRamanParams,
} from '../../modules/raman/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export const DECONV_COMPONENT_COLORS = [
  '#E11D48', // rose-600
  '#0D9488', // teal-600
  '#7C3AED', // violet-600
  '#D97706', // amber-600
  '#0284C7', // sky-600
  '#16A34A', // green-600
  '#DB2777', // pink-600
  '#EA580C', // orange-600
] as const;

export interface RamanDeconvolutionPanelProps {
  sampleName: string;
  result: RamanResult;
  params?: ResolvedRamanParams;
  onChangeParams?: (next: ResolvedRamanParams) => void;
}

const PROFILE_OPTIONS: ReadonlyArray<{ value: RamanPeakProfile; label: string }> =
  [
    { value: 'pseudo_voigt', label: 'Pseudo-Voigt' },
    { value: 'lorentzian', label: 'Lorentziana' },
    { value: 'gaussian', label: 'Gaussiana' },
  ];

const LOCAL_BASELINE_OPTIONS: ReadonlyArray<{
  value: RamanDeconvolutionBaselineMode;
  label: string;
}> = [
  { value: 'linear', label: 'Linear local' },
  { value: 'constant', label: 'Constante local' },
  { value: 'none', label: 'Nenhuma (zero)' },
];

const SELECT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400';

/**
 * Painel completo de Deconvolução Multi-Pico (Levenberg–Marquardt) com
 * configuração de janela, sementes editáveis (travar centro/FWHM, perfil),
 * atalho Carbono D/G/D', métricas de ajuste (R², R²_aj, RMSE, convergência)
 * e tabela de componentes com cópia Word/Excel e LaTeX.
 */
export function RamanDeconvolutionPanel({
  sampleName,
  result,
  params: paramsProp,
  onChangeParams: onChangeProp,
}: RamanDeconvolutionPanelProps) {
  const bridge = useRamanWorkspaceBridge();
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  const params = paramsProp ?? bridge.activeParams ?? result.resolvedParams;
  const onChangeParams = onChangeProp ?? bridge.updateActiveParams;
  const deconvParams = params.deconvolution;
  const deconv = result.deconvolution;
  const isNorm = result.resolvedParams.normalization !== 'none';

  if (!onChangeParams) return null;

  const updateDeconv = (patch: Partial<ResolvedRamanParams['deconvolution']>) => {
    onChangeParams({
      ...params,
      deconvolution: {
        ...deconvParams,
        ...patch,
      },
    });
  };

  const handleInitFromDetected = () => {
    const seeds = buildSeedsFromDetectedPeaks(
      result.peaks,
      deconvParams.fitMinCm1,
      deconvParams.fitMaxCm1,
      deconvParams.defaultProfile,
    );
    updateDeconv({
      peaks: seeds,
      enabled: seeds.length > 0 ? true : deconvParams.enabled,
    });
  };

  const handleCarbonPreset = () => {
    const profile = deconvParams.defaultProfile;
    const defaultEta =
      profile === 'lorentzian' ? 1 : profile === 'gaussian' ? 0 : 0.5;
    const carbonSeeds: RamanDeconvolutionPeakSeed[] = [
      {
        id: 'carbon-d',
        label: 'Banda D',
        centerCm1: 1350,
        fwhmCm1: 75,
        profile,
        eta: defaultEta,
        lockCenter: false,
        lockFwhm: false,
      },
      {
        id: 'carbon-g',
        label: 'Banda G',
        centerCm1: 1585,
        fwhmCm1: 55,
        profile,
        eta: defaultEta,
        lockCenter: false,
        lockFwhm: false,
      },
      {
        id: 'carbon-dprime',
        label: "Ombro D'",
        centerCm1: 1622,
        fwhmCm1: 30,
        profile,
        eta: defaultEta,
        lockCenter: false,
        lockFwhm: false,
      },
    ];
    onChangeParams({
      ...params,
      peakRatio: {
        ...params.peakRatio,
        enabled: true,
        peak1TargetCm1: 1350,
        peak2TargetCm1: 1585,
        toleranceCm1: 55,
        peak1Label: 'D',
        peak2Label: 'G',
      },
      deconvolution: {
        ...deconvParams,
        enabled: true,
        fitMinCm1: 1100,
        fitMaxCm1: 1800,
        peaks: carbonSeeds,
        useForPeakRatio: true,
      },
    });
  };

  const handleAddManualPeak = () => {
    const mid = Math.round(0.5 * (deconvParams.fitMinCm1 + deconvParams.fitMaxCm1));
    const idx = deconvParams.peaks.length + 1;
    const profile = deconvParams.defaultProfile;
    const newSeed: RamanDeconvolutionPeakSeed = {
      id: `manual-${Date.now()}-${idx}`,
      label: `Pico ${idx}`,
      centerCm1: mid,
      fwhmCm1: 35,
      profile,
      eta: profile === 'lorentzian' ? 1 : profile === 'gaussian' ? 0 : 0.5,
      lockCenter: false,
      lockFwhm: false,
    };
    updateDeconv({ peaks: [...deconvParams.peaks, newSeed] });
  };

  const handleUpdateSeed = (
    idx: number,
    patch: Partial<RamanDeconvolutionPeakSeed>,
  ) => {
    const next = deconvParams.peaks.map((seed, i) =>
      i === idx ? { ...seed, ...patch } : seed,
    );
    updateDeconv({ peaks: next });
  };

  const handleRemoveSeed = (idx: number) => {
    const next = deconvParams.peaks.filter((_, i) => i !== idx);
    updateDeconv({
      peaks: next,
      enabled: next.length > 0 ? deconvParams.enabled : false,
    });
  };

  const handleRunFit = () => {
    const seeds =
      deconvParams.peaks.length > 0
        ? deconvParams.peaks
        : buildSeedsFromDetectedPeaks(
            result.peaks,
            deconvParams.fitMinCm1,
            deconvParams.fitMaxCm1,
            deconvParams.defaultProfile,
          );
    updateDeconv({ enabled: true, peaks: seeds });
  };

  const getTableData = () => buildRamanDeconvolutionTableData(sampleName, result);

  return (
    <section className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Deconvolução Multi-Pico (Levenberg–Marquardt)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Ajuste não linear de bandas sobrepostas (Lorentziana, Gaussiana ou
            Pseudo-Voigt) com áreas analíticas exatas e gráfico de resíduos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {deconvParams.enabled && (
            <button
              type="button"
              onClick={() => updateDeconv({ enabled: false })}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Desativar ajuste
            </button>
          )}
          <button
            type="button"
            onClick={handleRunFit}
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-600 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Executar ajuste
          </button>
        </div>
      </div>

      {/* Controles da janela, perfil e linha de base local */}
      <div className="grid grid-cols-2 gap-2.5 rounded-md border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-4 dark:border-slate-800 dark:bg-[#1A2234]/50">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Janela mín. (cm⁻¹)
          </span>
          <DecimalInput
            value={deconvParams.fitMinCm1}
            decimals={0}
            onValueChange={(v) => updateDeconv({ fitMinCm1: v })}
            className="w-full"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Janela máx. (cm⁻¹)
          </span>
          <DecimalInput
            value={deconvParams.fitMaxCm1}
            decimals={0}
            onValueChange={(v) => updateDeconv({ fitMaxCm1: v })}
            className="w-full"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Perfil padrão
          </span>
          <AppSelect
            value={deconvParams.defaultProfile}
            onChange={(e) => {
              const nextProfile = e.target.value as RamanPeakProfile;
              updateDeconv({
                defaultProfile: nextProfile,
                peaks: deconvParams.peaks.map((p) => ({
                  ...p,
                  profile: nextProfile,
                  eta:
                    nextProfile === 'lorentzian'
                      ? 1
                      : nextProfile === 'gaussian'
                        ? 0
                        : p.eta ?? 0.5,
                })),
              });
            }}
            className={SELECT_CLS}
          >
            {PROFILE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </AppSelect>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Linha de base local
          </span>
          <AppSelect
            value={deconvParams.localBaseline}
            onChange={(e) =>
              updateDeconv({
                localBaseline: e.target.value as RamanDeconvolutionBaselineMode,
              })
            }
            className={SELECT_CLS}
          >
            {LOCAL_BASELINE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </AppSelect>
        </label>
      </div>

      {/* Botões de inicialização e atalhos */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleInitFromDetected}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Wand2 className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            Inicializar pelos picos detectados
          </button>

          <button
            type="button"
            onClick={handleAddManualPeak}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar pico manual
          </button>

          <button
            type="button"
            onClick={handleCarbonPreset}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-200 bg-teal-50/70 px-2.5 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100/80 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-900/50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Carbono D / G / D&apos; (1100–1800 cm⁻¹)
          </button>
        </div>

        <Switch
          checked={deconvParams.useForPeakRatio}
          onChange={(checked) => updateDeconv({ useForPeakRatio: checked })}
          label="Usar na razão I₁/I₂ e L_a"
        />
      </div>

      {/* Lista editável de sementes */}
      {deconvParams.peaks.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Sementes de picos ({deconvParams.peaks.length})
          </div>
          <div className="space-y-1.5">
            {deconvParams.peaks.map((seed, idx) => {
              const color =
                DECONV_COMPONENT_COLORS[idx % DECONV_COMPONENT_COLORS.length];
              return (
                <div
                  key={seed.id}
                  className="grid grid-cols-12 items-center gap-2 rounded-md border border-slate-200/80 bg-slate-50/50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-[#1A2234]/40"
                >
                  <div className="col-span-3 flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={seed.label ?? `Pico ${idx + 1}`}
                      onChange={(e) =>
                        handleUpdateSeed(idx, { label: e.target.value })
                      }
                      aria-label={`Rótulo da componente ${idx + 1}`}
                      className="w-full min-w-0 rounded border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </div>

                  <div className="col-span-3 flex items-center gap-1">
                    <DecimalInput
                      value={seed.centerCm1}
                      decimals={1}
                      onValueChange={(v) =>
                        handleUpdateSeed(idx, { centerCm1: v })
                      }
                      className="w-full"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateSeed(idx, { lockCenter: !seed.lockCenter })
                      }
                      title={
                        seed.lockCenter
                          ? 'Centro travado (clique para destravar)'
                          : 'Centro livre (clique para travar)'
                      }
                      className={`rounded border p-1 transition-colors ${
                        seed.lockCenter
                          ? 'border-amber-400 bg-amber-50 text-amber-700 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-400'
                      }`}
                    >
                      {seed.lockCenter ? (
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="col-span-3 flex items-center gap-1">
                    <DecimalInput
                      value={seed.fwhmCm1}
                      decimals={1}
                      onValueChange={(v) =>
                        handleUpdateSeed(idx, { fwhmCm1: Math.max(2, v) })
                      }
                      className="w-full"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateSeed(idx, { lockFwhm: !seed.lockFwhm })
                      }
                      title={
                        seed.lockFwhm
                          ? 'FWHM travada (clique para destravar)'
                          : 'FWHM livre (clique para travar)'
                      }
                      className={`rounded border p-1 transition-colors ${
                        seed.lockFwhm
                          ? 'border-amber-400 bg-amber-50 text-amber-700 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-400'
                      }`}
                    >
                      {seed.lockFwhm ? (
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="col-span-2">
                    <AppSelect
                      value={seed.profile}
                      onChange={(e) => {
                        const nextProfile = e.target.value as RamanPeakProfile;
                        handleUpdateSeed(idx, {
                          profile: nextProfile,
                          eta:
                            nextProfile === 'lorentzian'
                              ? 1
                              : nextProfile === 'gaussian'
                                ? 0
                                : seed.eta ?? 0.5,
                        });
                      }}
                      className={SELECT_CLS}
                    >
                      <option value="pseudo_voigt">p-Voigt</option>
                      <option value="lorentzian">Lorentz</option>
                      <option value="gaussian">Gauss</option>
                    </AppSelect>
                  </div>

                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveSeed(idx)}
                      title="Remover componente"
                      className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Colunas das sementes: Rótulo · Centro inicial (cm⁻¹) + trava · FWHM
            inicial (cm⁻¹) + trava · Perfil.
          </div>
        </div>
      )}

      {/* Resultados do ajuste */}
      {deconv && (
        <div className="mt-4 space-y-3 border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
          {/* Badges de métricas globais */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span
                className={`rounded-md px-2 py-1 font-semibold ${
                  deconv.converged
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                {deconv.converged
                  ? `Convergiu (${deconv.iterations} iter.)`
                  : `Sem convergência estrita (${deconv.iterations} iter.)`}
              </span>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-800 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100">
                R² = {formatDisplayNumber(deconv.r2, 4)}
              </span>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200">
                R²<sub>aj</sub> = {formatDisplayNumber(deconv.r2Adjusted, 4)}
              </span>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200">
                RMSE = {formatDisplayNumber(deconv.rmse, isNorm ? 4 : 2)}
              </span>
              {result.peakRatio?.source === 'deconvolution' && (
                <span className="rounded-md bg-teal-50 px-2 py-1 font-semibold text-teal-800 dark:bg-teal-950/50 dark:text-teal-300">
                  Razão I₁/I₂ atualizada pela deconvolução
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyWithKey('tsv', buildTsvTable(getTableData()))
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'tsv' ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="text-emerald-700 dark:text-emerald-300">
                      Copiado!
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar Word/Excel</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  void copyWithKey('latex', buildLatexTable(getTableData()))
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'latex' ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="text-emerald-700 dark:text-emerald-300">
                      Copiado!
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar LaTeX</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Tabela das componentes ajustadas */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3 text-right">Centro (cm⁻¹)</th>
                  <th className="py-2 pr-3 text-right">Amplitude</th>
                  <th className="py-2 pr-3 text-right">FWHM (cm⁻¹)</th>
                  <th className="py-2 pr-3 text-right">Área analítica</th>
                  <th className="py-2 pr-3 text-right">% Área</th>
                  <th className="py-2 pr-3 text-right">η</th>
                  <th className="py-2">Atribuição provável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800/80">
                {deconv.components.map((comp, idx) => {
                  const color =
                    DECONV_COMPONENT_COLORS[idx % DECONV_COMPONENT_COLORS.length];
                  const assignment =
                    comp.suggestedAssignments.length > 0
                      ? comp.suggestedAssignments
                          .slice(0, 2)
                          .map((a) => a.band)
                          .join('; ')
                      : '—';
                  return (
                    <tr
                      key={comp.id}
                      className="text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50"
                    >
                      <td className="py-2 pr-3 font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: color }}
                            aria-hidden="true"
                          />
                          <span>{idx + 1}</span>
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {formatDisplayNumber(comp.centerCm1, 1)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {formatDisplayNumber(comp.amplitude, isNorm ? 4 : 1)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {formatDisplayNumber(comp.fwhmCm1, 1)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {formatDisplayNumber(comp.area, isNorm ? 4 : 1)}
                      </td>
                      <td className="py-2 pr-3 text-right font-medium text-blue-700 dark:text-sky-400">
                        {formatDisplayNumber(comp.areaFractionPct, 1)}%
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {formatDisplayNumber(comp.eta, 2)}
                      </td>
                      <td className="max-w-[240px] truncate py-2 font-sans">
                        {assignment}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
