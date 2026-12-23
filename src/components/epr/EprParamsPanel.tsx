import { ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { useState } from 'react';
import {
  EPR_BAND_PRESETS_GHZ,
  type EprAbsorptionBaselineMode,
  type EprDerivativeBaselineMode,
  type EprFieldUnit,
  type EprInputType,
  type EprLineshapeModel,
  type EprMicrowaveBand,
  type ResolvedEprParams,
} from '../../modules/epr/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface EprParamsPanelProps {
  params: ResolvedEprParams;
  onChange: (next: ResolvedEprParams) => void;
  onApplyToAll?: () => void;
}

const BAND_BUTTONS: ReadonlyArray<{ band: EprMicrowaveBand; label: string; freq: number }> = [
  { band: 'S', label: 'S · 3,0', freq: EPR_BAND_PRESETS_GHZ.S },
  { band: 'X', label: 'X · 9,5', freq: EPR_BAND_PRESETS_GHZ.X },
  { band: 'Q', label: 'Q · 34,0', freq: EPR_BAND_PRESETS_GHZ.Q },
  { band: 'W', label: 'W · 94,0', freq: EPR_BAND_PRESETS_GHZ.W },
];

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

/**
 * Painel de parâmetros do módulo de Ressonância Paramagnética Eletrônica (CW-EPR / RPE).
 */
export function EprParamsPanel({
  params,
  onChange,
  onApplyToAll,
}: EprParamsPanelProps) {
  const [quantOpen, setQuantOpen] = useState(
    params.sampleMassMg !== null ||
      params.receiverGain !== null ||
      params.modulationAmpMt !== null ||
      params.microwavePowerMw !== null,
  );

  const patch = (partial: Partial<ResolvedEprParams>) => {
    onChange({ ...params, ...partial });
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Parâmetros CW-EPR
        </h3>
        {onApplyToAll && (
          <button
            type="button"
            onClick={onApplyToAll}
            title="Aplicar estes parâmetros a todas as amostras carregadas"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3 w-3" />
            Aplicar a todas
          </button>
        )}
      </div>

      {/* Unidade do campo magnético X */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Unidade do Campo Magnético (B)
        </label>
        <AppSelect
          value={params.fieldUnit}
          onChange={(e) => patch({ fieldUnit: e.target.value as EprFieldUnit })}
          className="w-full text-xs"
        >
          <option value="mT">Militesla — mT (padrão SI)</option>
          <option value="G">Gauss — G (1 mT = 10 G)</option>
          <option value="T">Tesla — T (1 T = 1000 mT)</option>
        </AppSelect>
      </div>

      {/* Frequência de micro-ondas + presets rápidos de banda */}
      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Frequência de Micro-ondas ν (GHz)
        </label>
        <input
          type="number"
          step="0.001"
          min="0.1"
          value={params.microwaveFreqGhz}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) {
              patch({ microwaveFreqGhz: v });
            }
          }}
          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
        />
        <div className="grid grid-cols-4 gap-1">
          {BAND_BUTTONS.map((b) => {
            const active = Math.abs(params.microwaveFreqGhz - b.freq) < 0.05;
            return (
              <button
                key={b.band}
                type="button"
                onClick={() => patch({ microwaveFreqGhz: b.freq })}
                className={`rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {b.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tipo de sinal de entrada */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Tipo de Sinal de Entrada
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { value: 'first_derivative', label: "1ª Derivada (dχ''/dB)" },
              { value: 'absorption', label: "Absorção (χ'')" },
            ] as ReadonlyArray<{ value: EprInputType; label: string }>
          ).map((opt) => {
            const active = params.inputType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => patch({ inputType: opt.value })}
                className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Linha de base em 2 estágios */}
      <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#1A2234]/40">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Linha de Base (2 Estágios — Eaton 2010)
        </p>

        <div className="space-y-1">
          <label className="block text-xs text-slate-600 dark:text-slate-300">
            Estágio 1 — 1ª Derivada (dχ&apos;&apos;/dB)
          </label>
          <AppSelect
            value={params.derivativeBaseline}
            onChange={(e) =>
              patch({
                derivativeBaseline: e.target.value as EprDerivativeBaselineMode,
              })
            }
            className="w-full text-xs"
          >
            <option value="none">Nenhuma</option>
            <option value="constant">Constante (média das bordas)</option>
            <option value="linear">Linear (ajuste nas bordas)</option>
          </AppSelect>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span>Fração das bordas</span>
            <span className="font-mono font-semibold">
              {Math.round(params.baselineEdgeFraction * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={25}
            step={1}
            value={Math.round(params.baselineEdgeFraction * 100)}
            onChange={(e) =>
              patch({ baselineEdgeFraction: Number(e.target.value) / 100 })
            }
            className="w-full accent-blue-600 dark:accent-sky-400"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs text-slate-600 dark:text-slate-300">
            Estágio 2 — Absorção (pré-DI)
          </label>
          <AppSelect
            value={params.absorptionBaseline}
            onChange={(e) =>
              patch({
                absorptionBaseline: e.target.value as EprAbsorptionBaselineMode,
              })
            }
            className="w-full text-xs"
          >
            <option value="none">Nenhuma</option>
            <option value="linear">Linear (remove drift residual)</option>
          </AppSelect>
        </div>
      </div>

      {/* Suavização Savitzky-Golay */}
      <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#1A2234]/40">
        <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
          <span>Suavização Savitzky–Golay</span>
          <input
            type="checkbox"
            checked={params.smoothingEnabled}
            onChange={(e) => patch({ smoothingEnabled: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-800"
          />
        </label>

        {params.smoothingEnabled && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="block">
              <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                Janela (ímpar)
              </span>
              <input
                type="number"
                min={5}
                max={51}
                step={2}
                value={params.smoothingWindow}
                onChange={(e) => {
                  let v = Math.max(5, Math.round(Number(e.target.value) || 5));
                  if (v % 2 === 0) v += 1;
                  patch({
                    smoothingWindow: v,
                    smoothingPolyOrder: Math.min(params.smoothingPolyOrder, v - 1),
                  });
                }}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                Ordem polinomial
              </span>
              <AppSelect
                value={params.smoothingPolyOrder}
                onChange={(e) =>
                  patch({ smoothingPolyOrder: Number(e.target.value) })
                }
                className="w-full text-xs"
              >
                <option value={1}>Grau 1</option>
                <option value={2}>Grau 2</option>
                <option value={3}>Grau 3</option>
                <option value={4}>Grau 4</option>
              </AppSelect>
            </label>
          </div>
        )}
      </div>

      {/* Ajuste de forma de linha */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Ajuste de Forma de Linha (1ª Derivada)
        </label>
        <AppSelect
          value={params.lineshapeModel}
          onChange={(e) =>
            patch({ lineshapeModel: e.target.value as EprLineshapeModel })
          }
          className="w-full text-xs"
        >
          <option value="auto">Automático (Lorentziana vs. Gaussiana)</option>
          <option value="lorentzian">Lorentziana (homogêneo)</option>
          <option value="gaussian">Gaussiana (não homogêneo)</option>
          <option value="none">Desligado</option>
        </AppSelect>
      </div>

      {/* Seção recolhível: Normalização quantitativa de spins */}
      <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 dark:border-slate-800 dark:bg-[#1A2234]/30">
        <button
          type="button"
          onClick={() => setQuantOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
        >
          <span>Normalização Quantitativa (DI_norm)</span>
          {quantOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          )}
        </button>

        {quantOpen && (
          <div className="grid grid-cols-2 gap-2 border-t border-slate-200/70 p-3 dark:border-slate-800">
            <label className="block">
              <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                Massa (mg)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="ex.: 10"
                value={params.sampleMassMg ?? ''}
                onChange={(e) =>
                  patch({ sampleMassMg: parseOptionalNumber(e.target.value) })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                Ganho do receptor
              </span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="ex.: 1000"
                value={params.receiverGain ?? ''}
                onChange={(e) =>
                  patch({ receiverGain: parseOptionalNumber(e.target.value) })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                Modulação (mT)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="ex.: 0.1"
                value={params.modulationAmpMt ?? ''}
                onChange={(e) =>
                  patch({ modulationAmpMt: parseOptionalNumber(e.target.value) })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                Potência (mW)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="ex.: 2.0"
                value={params.microwavePowerMw ?? ''}
                onChange={(e) =>
                  patch({ microwavePowerMw: parseOptionalNumber(e.target.value) })
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
