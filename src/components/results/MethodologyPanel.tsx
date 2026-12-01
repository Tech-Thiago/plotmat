import { BookOpen, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import type {
  BibliographicReference,
  MethodologyDoc,
  MethodologyFormula,
} from '../../core/types/index.ts';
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

export interface AppliedStandardsSectionProps {
  methodology: MethodologyDoc;
}

/**
 * Lista de normas técnicas aplicadas (ou fallback para `references`),
 * exibindo código, organização, título oficial, escopo e uso no PlotMat.
 */
export function AppliedStandardsSection({
  methodology,
}: AppliedStandardsSectionProps) {
  const standards = methodology.appliedStandards;

  if (standards && standards.length > 0) {
    return (
      <div className="space-y-3">
        {standards.map((std) => (
          <article
            key={std.code}
            className="rounded-lg border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/60"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md border border-blue-200/80 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
                {std.code}
              </span>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {std.organization}
              </span>
            </div>

            <h5 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {std.title}
            </h5>

            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {std.scope}
            </p>

            <div className="mt-2.5 rounded-md border border-slate-200/80 bg-white px-3 py-2 text-sm leading-relaxed text-slate-700 dark:border-slate-700/80 dark:bg-[#111827] dark:text-slate-200">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Como é aplicada no PlotMat:{' '}
              </span>
              {std.appliedInPlotMat}
            </div>
          </article>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {methodology.references.map((ref) => (
        <article
          key={ref.code}
          className="rounded-lg border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/60"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md border border-blue-200/80 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
              {ref.code}
            </span>
          </div>
          <h5 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {ref.title}
          </h5>
          {ref.notes && (
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {ref.notes}
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

export interface MethodologyFormulasSectionProps {
  formulas: MethodologyFormula[];
  units: Record<string, string>;
}

/**
 * Grade de equações em KaTeX com cópia de LaTeX e tabela de unidades adotadas.
 */
export function MethodologyFormulasSection({
  formulas,
  units,
}: MethodologyFormulasSectionProps) {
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

  const unitEntries = Object.entries(units);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {formulas.map((f) => {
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
                      <Check
                        className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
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

      {unitEntries.length > 0 && (
        <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
          <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Unidades Adotadas
          </h5>
          <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {unitEntries.map(([symbol, unit]) => (
              <div
                key={symbol}
                className="flex items-center justify-between border-b border-slate-200/70 py-1.5 text-sm dark:border-slate-800"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  <MathFormula latex={formatSymbolAsLatex(symbol)} />
                </span>
                <span className="tabular-nums text-slate-600 dark:text-slate-300">
                  {unit}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface MethodologyAssumptionsSectionProps {
  assumptions: string[];
  limitations: string[];
}

/**
 * Hipóteses físicas, tratamento numérico/estatístico e limitações conhecidas.
 */
export function MethodologyAssumptionsSection({
  assumptions,
  limitations,
}: MethodologyAssumptionsSectionProps) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
        <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Hipóteses e Tratamento Numérico
        </h5>
        <ul className="list-disc space-y-1.5 pl-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {assumptions.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>

      <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
        <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Limitações Conhecidas
        </h5>
        <ul className="list-disc space-y-1.5 pl-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {limitations.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export interface BibliographicReferencesSectionProps {
  references: BibliographicReference[];
}

/**
 * Lista numerada de referências bibliográficas acadêmicas e notas de fundamentação.
 */
export function BibliographicReferencesSection({
  references,
}: BibliographicReferencesSectionProps) {
  if (references.length === 0) return null;

  return (
    <ol className="space-y-2.5">
      {references.map((ref, idx) => (
        <li
          key={ref.citation}
          className="flex gap-3 rounded-md border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-sm leading-relaxed dark:border-slate-800 dark:bg-[#1A2234]/60"
        >
          <span className="shrink-0 tabular-nums font-semibold text-blue-700 dark:text-sky-400">
            {idx + 1}.
          </span>
          <div className="min-w-0">
            <p className="text-slate-800 dark:text-slate-100">{ref.citation}</p>
            {ref.note && (
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {ref.note}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Conteúdo de transparência metodológica apresentando fórmulas em KaTeX,
 * botão para cópia de LaTeX, unidades, hipóteses, limitações, normas técnicas e referências bibliográficas.
 */
export function MethodologyPanel({ methodology }: MethodologyPanelProps) {
  return (
    <div className="space-y-6 text-sm text-slate-700 dark:text-slate-300">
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

      <section>
        <h4 className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Equações e Modelos Matemáticos
        </h4>
        <MethodologyFormulasSection
          formulas={methodology.formulas}
          units={methodology.units}
        />
      </section>

      <section>
        <h4 className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Tratamento Numérico, Hipóteses e Limitações
        </h4>
        <MethodologyAssumptionsSection
          assumptions={methodology.assumptions}
          limitations={methodology.limitations}
        />
      </section>

      <section>
        <h4 className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Normas Técnicas Aplicadas
        </h4>
        <AppliedStandardsSection methodology={methodology} />
      </section>

      {methodology.bibliographicReferences &&
        methodology.bibliographicReferences.length > 0 && (
          <section>
            <h4 className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Referências Bibliográficas
            </h4>
            <BibliographicReferencesSection
              references={methodology.bibliographicReferences}
            />
          </section>
        )}
    </div>
  );
}
