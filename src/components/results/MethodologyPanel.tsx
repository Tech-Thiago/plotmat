import { BookOpen, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import type { MethodologyDoc } from '../../core/types/index.ts';
import { MathFormula } from '../ui/index.ts';

export interface MethodologyPanelProps {
  methodology: MethodologyDoc;
}

const SYMBOL_TO_LATEX: Record<string, string> = {
  A0: 'A_0',
  L0: 'L_0',
  sigma: '\\sigma',
  epsilon: '\\varepsilon',
  sigma_y: '\\sigma_y',
  sigma_UTS: '\\sigma_{\\text{UTS}}',
  sigma_v: '\\sigma_v',
  epsilon_v: '\\varepsilon_v',
  U_r: 'U_r',
  U_T: 'U_T',
  lambda: '\\lambda',
};

function formatSymbolAsLatex(symbol: string): string {
  if (SYMBOL_TO_LATEX[symbol]) {
    return SYMBOL_TO_LATEX[symbol];
  }
  if (/^[a-zA-Z]+_[a-zA-Z0-9]+$/.test(symbol) || /^[a-zA-Z]+$/.test(symbol)) {
    return symbol;
  }
  return `\\text{${symbol.replace(/[{}]/g, '')}}`;
}

/**
 * Conteúdo de transparência metodológica apresentando fórmulas em KaTeX,
 * botão para cópia de LaTeX, unidades, hipóteses, limitações e normas técnicas (ASTM/ISO).
 */
export function MethodologyPanel({ methodology }: MethodologyPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopyLatex = async (name: string, latex: string) => {
    try {
      await navigator.clipboard.writeText(latex);
      setCopiedKey(name);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === name ? null : prev));
      }, 1500);
    } catch {
      // Ignora caso clipboard não esteja disponível no contexto
    }
  };

  return (
    <div className="space-y-5 text-sm text-slate-700 dark:text-slate-300">
      <div className="flex items-start gap-2.5">
        <BookOpen
          className="mt-1 h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400"
          aria-hidden="true"
        />
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {methodology.title}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {methodology.summary}
          </p>
        </div>
      </div>

      <div>
        <h4 className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Fórmulas Empregadas
        </h4>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {methodology.formulas.map((f) => {
            const isCopied = copiedKey === f.name;
            return (
              <div
                key={f.name}
                className="flex flex-col justify-between rounded-md border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {f.name}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyLatex(f.name, f.latex)}
                    title="Copiar código LaTeX"
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span className="text-emerald-700 dark:text-emerald-300">
                          Copiado
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>LaTeX</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="my-2.5 rounded border border-slate-200/70 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-[#111827]">
                  <MathFormula latex={f.latex} displayMode />
                </div>

                {f.description && (
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {f.description}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div>
          <h4 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Unidades Adotadas
          </h4>
          <table className="w-full border-collapse text-sm">
            <tbody>
              {Object.entries(methodology.units).map(([symbol, unit]) => (
                <tr
                  key={symbol}
                  className="border-b border-slate-200/70 dark:border-slate-800"
                >
                  <td className="py-2 font-medium text-slate-800 dark:text-slate-200">
                    <MathFormula latex={formatSymbolAsLatex(symbol)} />
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <h4 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Hipóteses
          </h4>
          <ul className="list-disc space-y-1.5 pl-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {methodology.assumptions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Limitações Conhecidas
          </h4>
          <ul className="list-disc space-y-1.5 pl-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {methodology.limitations.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Referências Normativas
        </h4>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {methodology.references.map((ref) => (
            <li
              key={ref.code}
              className="rounded-md border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-sm leading-relaxed dark:border-slate-800 dark:bg-[#1A2234]/60"
            >
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {ref.code}
              </strong>
              {' — '}
              <span className="text-slate-600 dark:text-slate-300">{ref.title}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
