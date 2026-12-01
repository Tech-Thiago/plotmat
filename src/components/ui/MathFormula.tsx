import katex from 'katex';
import { useMemo } from 'react';

export interface MathFormulaProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

/**
 * Renderiza expressões matemáticas em notação científica via KaTeX,
 * com suporte a modo bloco (`displayMode`) e tema claro/escuro.
 */
export function MathFormula({
  latex,
  displayMode = false,
  className = '',
}: MathFormulaProps) {
  const html = useMemo(
    () =>
      katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false,
      }),
    [latex, displayMode],
  );

  if (displayMode) {
    return (
      <div
        className={`overflow-x-auto py-1.5 text-slate-900 dark:text-slate-100 [&_.katex]:text-[1.1rem] [&_.katex-display]:my-1 ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className={`text-slate-900 dark:text-slate-100 [&_.katex]:text-[0.95rem] ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
