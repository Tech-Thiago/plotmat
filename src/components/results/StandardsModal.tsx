import { BookOpen, Info, ShieldCheck, X } from 'lucide-react';
import { useEffect } from 'react';
import type { MethodologyDoc } from '../../core/types/index.ts';
import {
  AppliedStandardsSection,
  BibliographicReferencesSection,
  MethodologyAssumptionsSection,
  MethodologyFormulasSection,
} from './MethodologyPanel.tsx';

export interface StandardsModalProps {
  open: boolean;
  onClose: () => void;
  techniqueName: string;
  methodology: MethodologyDoc;
}

/**
 * Modal reutilizável de Normas e Referências vinculado dinamicamente à técnica ativa.
 * Consome diretamente `MethodologyDoc` como fonte única da verdade.
 */
export function StandardsModal({
  open,
  onClose,
  techniqueName,
  methodology,
}: StandardsModalProps) {
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[2px] sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="standards-modal-title"
        className="flex w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]"
      >
        {/* Cabeçalho fixo */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/90 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#1A2234]/70">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-sky-400/10 dark:text-sky-400">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="standards-modal-title"
                  className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100"
                >
                  Normas e Referências
                </h2>
                <span className="inline-flex items-center rounded-full border border-blue-200/80 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
                  {techniqueName}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {methodology.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Normas e Referências"
            title="Fechar"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Corpo com rolagem interna */}
        <div className="max-h-[82vh] space-y-6 overflow-y-auto px-5 py-5 text-sm text-slate-700 dark:text-slate-300">
          <div className="flex items-start gap-3 rounded-lg border border-blue-200/80 bg-blue-50/70 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-sky-500/25 dark:bg-sky-950/30 dark:text-slate-200">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Escopo Científico e Responsabilidade Experimental
              </p>
              <p className="mt-1">
                O PlotMat executa localmente no navegador os modelos matemáticos, ajustes numéricos e equações das normas técnicas citadas, mas não substitui a calibração do equipamento, o controle experimental do ensaio, a validação metrológica nem a interpretação física pelo pesquisador.
              </p>
            </div>
          </div>

          <section>
            <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              1. Normas Técnicas Aplicadas
            </h3>
            <AppliedStandardsSection methodology={methodology} />
          </section>

          <section>
            <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              2. Equações e Modelos Matemáticos
            </h3>
            <MethodologyFormulasSection
              formulas={methodology.formulas}
              units={methodology.units}
            />
          </section>

          <section>
            <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              3. Tratamento Numérico, Hipóteses e Limitações
            </h3>
            <MethodologyAssumptionsSection
              assumptions={methodology.assumptions}
              limitations={methodology.limitations}
            />
          </section>

          {methodology.bibliographicReferences &&
            methodology.bibliographicReferences.length > 0 && (
              <section>
                <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  4. Referências Bibliográficas
                </h3>
                <BibliographicReferencesSection
                  references={methodology.bibliographicReferences}
                />
              </section>
            )}
        </div>

        {/* Rodapé discreto */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/90 bg-slate-50/80 px-5 py-3 dark:border-slate-800 dark:bg-[#1A2234]/70">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span>
              Todos os cálculos seguem as referências acima e são executados localmente no navegador.
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
