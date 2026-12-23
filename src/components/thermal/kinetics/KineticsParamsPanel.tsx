import { Plus, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { SCIENTIFIC_FILE_ACCEPT } from '../../../core/parser/index.ts';
import type { ThermalKineticsWorkspace } from '../../../hooks/useThermalKineticsWorkspace.ts';
import {
  getKineticsPresetsByMode,
  type AvramiFractionInput,
  type AvramiTimeUnit,
  type IsoconversionalValueType,
  type KineticsBetaUnit,
  type KineticsMode,
  type KineticsTempUnit,
} from '../../../modules/thermal/index.ts';
import { AppSelect } from '../../ui/index.ts';

export interface KineticsParamsPanelProps {
  workspace: ThermalKineticsWorkspace;
}

/**
 * Painel lateral de configuração de Cinética Térmica (Kissinger, Isoconversional OFW/KAS e Avrami/JMAK).
 * Utiliza exclusivamente `AppSelect` para seletores.
 */
export function KineticsParamsPanel({ workspace }: KineticsParamsPanelProps) {
  const { mode } = workspace;
  const kissingerFileRef = useRef<HTMLInputElement>(null);
  const isoFilesRef = useRef<HTMLInputElement>(null);
  const avramiFileRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const modePresets = getKineticsPresetsByMode(mode);

  const handleKissingerUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      await workspace.importKissingerFile(file);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Erro ao ler arquivo Kissinger.',
      );
    }
  };

  const handleIsoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    try {
      await workspace.addIsoFiles(Array.from(files));
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Erro ao ler curvas isoconversionais.',
      );
    }
  };

  const handleAvramiUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      await workspace.importAvramiFile(file);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Erro ao ler arquivo Avrami.',
      );
    }
  };

  return (
    <div className="space-y-4 rounded-lg border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Cabeçalho e seletor de modo */}
      <div className="space-y-2.5 border-b border-slate-200/80 pb-3.5 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Cinética Térmica
          </h2>
          {workspace.hasData && (
            <button
              type="button"
              onClick={workspace.resetWorkspace}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300"
            >
              <RotateCcw className="h-3 w-3" />
              Limpar
            </button>
          )}
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Método cinético
          </span>
          <AppSelect
            value={mode}
            onChange={(e) => {
              setUploadError(null);
              workspace.setMode(e.target.value as KineticsMode);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
          >
            <option value="kissinger">Kissinger (ASTM E698)</option>
            <option value="isoconversional">
              Isoconversional (OFW · ASTM E1641 / KAS)
            </option>
            <option value="avrami">
              Avrami / JMAK (Cristalização Isotérmica)
            </option>
          </AppSelect>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Nome da amostra / ensaio
          </span>
          <input
            type="text"
            value={workspace.activeSampleName}
            onChange={(e) => workspace.setActiveSampleName(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
          />
        </label>

        {/* Botão de preset calibrado do modo ativo */}
        {modePresets.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setUploadError(null);
              workspace.loadPreset(modePresets[0]);
            }}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100/80 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-950/70"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Carregar preset calibrado
          </button>
        )}
      </div>

      {/* Controles específicos do modo KISSINGER */}
      {mode === 'kissinger' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de Tp
              </span>
              <AppSelect
                value={workspace.kissingerParams.tempUnit}
                onChange={(e) =>
                  workspace.updateKissingerParams({
                    tempUnit: e.target.value as KineticsTempUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="C">°C (Celsius)</option>
                <option value="K">K (Kelvin)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de β
              </span>
              <AppSelect
                value={workspace.kissingerParams.betaUnit}
                onChange={(e) =>
                  workspace.updateKissingerParams({
                    betaUnit: e.target.value as KineticsBetaUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="K_min">°C/min (K/min)</option>
                <option value="K_s">K/s</option>
              </AppSelect>
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Pares (β, Tp) ({workspace.kissingerPoints.length})
            </span>
            <div className="flex items-center gap-1.5">
              <input
                ref={kissingerFileRef}
                type="file"
                accept={SCIENTIFIC_FILE_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  void handleKissingerUpload(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => kissingerFileRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
              >
                <Upload className="h-3 w-3" />
                CSV/TXT
              </button>
              <button
                type="button"
                onClick={workspace.addKissingerPoint}
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3 w-3" />
                Linha
              </button>
            </div>
          </div>

          {/* Mini-editor de pares β / Tp */}
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
            {workspace.kissingerPoints.length === 0 ? (
              <p className="rounded-md border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Adicione ao menos 3 pares (β, Tp), importe um CSV ou carregue o
                preset calibrado.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-[1fr_1fr_28px] gap-1.5 px-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>
                    β (
                    {workspace.kissingerParams.betaUnit === 'K_s'
                      ? 'K/s'
                      : '°C/min'}
                    )
                  </span>
                  <span>
                    Tp ({workspace.kissingerParams.tempUnit === 'K' ? 'K' : '°C'})
                  </span>
                  <span />
                </div>
                {workspace.kissingerPoints.map((pt, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[1fr_1fr_28px] items-center gap-1.5"
                  >
                    <input
                      type="number"
                      step="any"
                      value={Number.isFinite(pt.beta) ? pt.beta : ''}
                      onChange={(e) =>
                        workspace.updateKissingerPoint(idx, {
                          beta: Number(e.target.value),
                        })
                      }
                      aria-label={`Taxa de aquecimento linha ${idx + 1}`}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                    />
                    <input
                      type="number"
                      step="any"
                      value={Number.isFinite(pt.tp) ? pt.tp : ''}
                      onChange={(e) =>
                        workspace.updateKissingerPoint(idx, {
                          tp: Number(e.target.value),
                        })
                      }
                      aria-label={`Temperatura de pico linha ${idx + 1}`}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => workspace.removeKissingerPoint(idx)}
                      title="Remover linha"
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-slate-200 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* Controles específicos do modo ISOCONVERSIONAL (OFW / KAS) */}
      {mode === 'isoconversional' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tipo de sinal Y
              </span>
              <AppSelect
                value={workspace.isoParams.valueType}
                onChange={(e) =>
                  workspace.updateIsoParams({
                    valueType: e.target.value as IsoconversionalValueType,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="mass_pct">Massa TGA (%)</option>
                <option value="mass_mg">Massa TGA (mg)</option>
                <option value="alpha">Conversão α (0–1)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de T
              </span>
              <AppSelect
                value={workspace.isoParams.tempUnit}
                onChange={(e) =>
                  workspace.updateIsoParams({
                    tempUnit: e.target.value as KineticsTempUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="C">°C (Celsius)</option>
                <option value="K">K (Kelvin)</option>
              </AppSelect>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                α mín
              </span>
              <input
                type="number"
                min={0.02}
                max={0.8}
                step={0.05}
                value={workspace.isoParams.alphaMin}
                onChange={(e) =>
                  workspace.updateIsoParams({
                    alphaMin: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                α máx
              </span>
              <input
                type="number"
                min={0.2}
                max={0.98}
                step={0.05}
                value={workspace.isoParams.alphaMax}
                onChange={(e) =>
                  workspace.updateIsoParams({
                    alphaMax: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Passo Δα
              </span>
              <input
                type="number"
                min={0.02}
                max={0.25}
                step={0.02}
                value={workspace.isoParams.alphaStep}
                onChange={(e) =>
                  workspace.updateIsoParams({
                    alphaStep: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Curvas Multi-Taxa ({workspace.isoCurves.length})
            </span>
            <div>
              <input
                ref={isoFilesRef}
                type="file"
                multiple
                accept={SCIENTIFIC_FILE_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  void handleIsoUpload(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => isoFilesRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
              >
                <Upload className="h-3 w-3" />
                Adicionar CSVs (3+)
              </button>
            </div>
          </div>

          <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
            {workspace.isoCurves.length === 0 ? (
              <p className="rounded-md border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Carregue 3 ou mais curvas TGA/conversão em taxas distintas (ex.:
                5, 10, 20 °C/min) ou use o preset calibrado.
              </p>
            ) : (
              workspace.isoCurves.map((curve) => (
                <div
                  key={curve.id}
                  className="space-y-1.5 rounded-md border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#1A2234]/60"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: curve.color }}
                      />
                      <span
                        className="truncate text-xs font-medium text-slate-800 dark:text-slate-100"
                        title={curve.fileName}
                      >
                        {curve.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => workspace.removeIsoCurve(curve.id)}
                      title="Remover curva"
                      className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex flex-1 items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="shrink-0">β (°C/min):</span>
                      <input
                        type="number"
                        step="any"
                        min={0.01}
                        value={Number.isFinite(curve.beta) ? curve.beta : ''}
                        onChange={(e) =>
                          workspace.updateIsoCurveBeta(
                            curve.id,
                            Number(e.target.value),
                          )
                        }
                        className="w-20 rounded border border-slate-300 bg-white px-1.5 py-0.5 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                      />
                    </label>
                    <span className="tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                      {curve.temp.length} pts
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Controles específicos do modo AVRAMI / JMAK */}
      {mode === 'avrami' && (
        <div className="space-y-3">
          <div>
            <input
              ref={avramiFileRef}
              type="file"
              accept={SCIENTIFIC_FILE_ACCEPT}
              className="hidden"
              onChange={(e) => {
                void handleAvramiUpload(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => avramiFileRef.current?.click()}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
            >
              <Upload className="h-3.5 w-3.5" />
              {workspace.avramiFileName
                ? `Substituir (${workspace.avramiFileName})`
                : 'Importar CSV/TXT (Tempo × X ou Fluxo)'}
            </button>
          </div>

          {workspace.avramiParsedTable &&
            workspace.avramiParsedTable.columns.length >= 2 && (
              <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#1A2234]/50">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Coluna X (Tempo)
                  </span>
                  <AppSelect
                    value={workspace.avramiXColIndex}
                    onChange={(e) =>
                      workspace.updateAvramiColumns(
                        Number(e.target.value),
                        workspace.avramiYColIndex,
                      )
                    }
                    className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  >
                    {workspace.avramiParsedTable.columns.map((c) => (
                      <option key={c.index} value={c.index}>
                        {c.name}
                      </option>
                    ))}
                  </AppSelect>
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Coluna Y (Sinal)
                  </span>
                  <AppSelect
                    value={workspace.avramiYColIndex}
                    onChange={(e) =>
                      workspace.updateAvramiColumns(
                        workspace.avramiXColIndex,
                        Number(e.target.value),
                      )
                    }
                    className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  >
                    {workspace.avramiParsedTable.columns.map((c) => (
                      <option key={c.index} value={c.index}>
                        {c.name}
                      </option>
                    ))}
                  </AppSelect>
                </label>
              </div>
            )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de Tempo
              </span>
              <AppSelect
                value={workspace.avramiParams.timeUnit}
                onChange={(e) =>
                  workspace.updateAvramiParams({
                    timeUnit: e.target.value as AvramiTimeUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="min">min (minutos)</option>
                <option value="s">s (segundos)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Formato da entrada Y
              </span>
              <AppSelect
                value={workspace.avramiParams.fractionInput}
                onChange={(e) =>
                  workspace.updateAvramiParams({
                    fractionInput: e.target.value as AvramiFractionInput,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="fraction_0_1">Fração X (0–1)</option>
                <option value="percent_0_100">Porcentagem (0–100%)</option>
                <option value="heat_flow_integrate">
                  Fluxo de Calor (integrar)
                </option>
              </AppSelect>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Indução t₀ ({workspace.avramiParams.timeUnit})
              </span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={workspace.avramiParams.inductionTimeT0}
                onChange={(e) =>
                  workspace.updateAvramiParams({
                    inductionTimeT0: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Ajuste X mín
              </span>
              <input
                type="number"
                min={0.01}
                max={0.5}
                step={0.01}
                value={workspace.avramiParams.fitAlphaMin}
                onChange={(e) =>
                  workspace.updateAvramiParams({
                    fitAlphaMin: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Ajuste X máx
              </span>
              <input
                type="number"
                min={0.5}
                max={0.99}
                step={0.01}
                value={workspace.avramiParams.fitAlphaMax}
                onChange={(e) =>
                  workspace.updateAvramiParams({
                    fitAlphaMax: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>
        </div>
      )}

      {(uploadError || workspace.computeError) && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {uploadError ?? workspace.computeError}
        </div>
      )}
    </div>
  );
}
