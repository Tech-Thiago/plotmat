import { AppSelect } from '../ui/index.ts';
import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type {
  DecimalSeparator,
  DetectedDelimiter,
  RawFilePreview,
} from '../../core/types/index.ts';

export interface ParserOverrideState {
  delimiter?: DetectedDelimiter;
  decimalSeparator?: DecimalSeparator;
  dataStartRowIndex?: number;
}

export interface RawPreviewDrawerProps {
  preview: RawFilePreview;
  overrides: ParserOverrideState;
  onChangeOverrides: (next: ParserOverrideState) => void;
}

function formatDelimiterLabel(delimiter: DetectedDelimiter): string {
  switch (delimiter) {
    case ';':
      return 'Ponto e vírgula (;)';
    case ',':
      return 'Vírgula (,)';
    case '\t':
      return 'Tabulação (TAB)';
    case 'whitespace':
      return 'Espaços';
  }
}

/**
 * Painel expansível com pré-visualização das linhas brutas do arquivo (`font-mono`)
 * e controles de sobrescrita do parser com tipografia padrão Inter.
 */
export function RawPreviewDrawer({
  preview,
  overrides,
  onChangeOverrides,
}: RawPreviewDrawerProps) {
  const [expanded, setExpanded] = useState(false);

  const hasOverrides =
    overrides.delimiter !== undefined ||
    overrides.decimalSeparator !== undefined ||
    overrides.dataStartRowIndex !== undefined;

  return (
    <div className="rounded-md border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-[#1A2234]/50">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm leading-snug font-medium text-slate-700 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-slate-800/60"
      >
        <span className="flex items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
          )}
          Inspeção do arquivo
        </span>
        <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
          {preview.encoding} · {preview.detectedDelimiter === '\t' ? 'TAB' : preview.detectedDelimiter} · L{preview.dataStartRowIndex + 1}
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-slate-200/80 p-3 text-sm dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2 rounded-md bg-white p-2.5 text-xs text-slate-600 dark:bg-[#111827] dark:text-slate-300">
            <div>
              Encoding:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {preview.encoding}
              </strong>
            </div>
            <div>
              Linhas:{' '}
              <strong className="tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {preview.totalLines}
              </strong>
            </div>
            <div>
              Delimitador:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {formatDelimiterLabel(preview.detectedDelimiter)}
              </strong>
            </div>
            <div>
              Decimal:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {preview.detectedDecimalSeparator === ',' ? 'Vírgula (,)' : 'Ponto (.)'}
              </strong>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Sobrescritas manuais
              </span>
              {hasOverrides && (
                <button
                  type="button"
                  onClick={() => onChangeOverrides({})}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Automático
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Delimitador
                </span>
                <AppSelect
                  value={overrides.delimiter ?? 'auto'}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChangeOverrides({
                      ...overrides,
                      delimiter: val === 'auto' ? undefined : (val as DetectedDelimiter),
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm leading-snug text-slate-800 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                >
                  <option value="auto">Auto</option>
                  <option value=";">;</option>
                  <option value=",">,</option>
                  <option value={'\t'}>TAB</option>
                  <option value="whitespace">Espaços</option>
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Decimal
                </span>
                <AppSelect
                  value={overrides.decimalSeparator ?? 'auto'}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChangeOverrides({
                      ...overrides,
                      decimalSeparator:
                        val === 'auto' ? undefined : (val as DecimalSeparator),
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm leading-snug text-slate-800 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                >
                  <option value="auto">Auto</option>
                  <option value=",">Vírgula (,)</option>
                  <option value=".">Ponto (.)</option>
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Linha inicial
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, preview.totalLines)}
                  placeholder="Auto"
                  value={
                    overrides.dataStartRowIndex !== undefined
                      ? overrides.dataStartRowIndex + 1
                      : ''
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      onChangeOverrides({ ...overrides, dataStartRowIndex: undefined });
                      return;
                    }
                    const n = Number.parseInt(raw, 10);
                    if (Number.isFinite(n) && n >= 1) {
                      onChangeOverrides({
                        ...overrides,
                        dataStartRowIndex: n - 1,
                      });
                    }
                  }}
                  className="w-full tabular-nums rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-800 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                />
              </label>
            </div>
          </div>

          <div className="max-h-44 overflow-auto rounded-md border border-slate-200 bg-slate-950 p-2.5 font-mono text-xs leading-relaxed text-slate-200 dark:border-slate-800">
            {preview.rawLines.map((line, idx) => {
              const isDataStart = idx >= preview.dataStartRowIndex;
              return (
                <div
                  key={idx}
                  className={`flex gap-2.5 whitespace-pre ${
                    isDataStart ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  <span className="w-6 shrink-0 select-none text-right tabular-nums text-slate-500">
                    {idx + 1}
                  </span>
                  <span>{line.length > 0 ? line : ' '}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
