/**
 * Estrutura tabular científica independente de técnica para exportação em
 * LaTeX (`booktabs`) e TSV (Word / Excel / Google Sheets).
 */
export interface ScientificTableData {
  caption: string;
  label: string;
  headers: string[];
  alignments?: Array<'l' | 'c' | 'r'>;
  rows: string[][];
  notes?: string[];
}

const LATEX_TEXT_ESCAPE_MAP: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '&': '\\&',
  '%': '\\%',
  '#': '\\#',
  $: '\\$',
  _: '\\_',
  '{': '\\{',
  '}': '\\}',
};

/**
 * Escapa caracteres reservados do LaTeX em passo único e converte símbolos
 * científicos Unicode para comandos matemáticos limpos sem gerar duplo escape.
 */
export function escapeLatexCell(raw: string): string {
  let text = raw.replace(
    /[\\&%#$_{}]/g,
    (ch) => LATEX_TEXT_ESCAPE_MAP[ch] ?? ch,
  );

  // Unidades compostas e símbolos com subscritos devem preceder substituições genéricas
  text = text
    .replace(/MJ\/m³/g, 'MJ/m$^3$')
    .replace(/mm²/g, 'mm$^2$')
    .replace(/σ₀,₂|σ\\_0,2/g, '$\\sigma_{0,2}$')
    .replace(/σ\\_UTS|σUTS/g, '$\\sigma_{\\text{UTS}}$')
    .replace(/ε\\_u|εu/g, '$\\varepsilon_u$')
    .replace(/ε\\_f|εf/g, '$\\varepsilon_f$')
    .replace(/ν\u0303/g, '$\\tilde{\\nu}$')
    .replace(/⁻¹/g, '$^{-1}$')
    .replace(/±/g, '$\\pm$')
    .replace(/°/g, '$^\\circ$')
    .replace(/θ/g, '$\\theta$')
    .replace(/λ/g, '$\\lambda$')
    .replace(/ν/g, '$\\nu$')
    .replace(/Δ/g, '$\\Delta$')
    .replace(/α/g, '$\\alpha$')
    .replace(/η/g, '$\\eta$')
    .replace(/μ/g, '$\\mu$')
    .replace(/Å/g, '\\AA{}')
    .replace(/×/g, '$\\times$')
    .replace(/−/g, '$-$')
    .replace(/τ/g, '$\\tau$')
    .replace(/ω/g, '$\\omega$')
    .replace(/σ/g, '$\\sigma$')
    .replace(/ε/g, '$\\varepsilon$')
    .replace(/₀/g, '$_0$')
    .replace(/₁/g, '$_1$')
    .replace(/₂/g, '$_2$')
    .replace(/₃/g, '$_3$')
    .replace(/⁺/g, '$^{+}$')
    .replace(/⁻/g, '$^{-}$')
    .replace(/²/g, '$^2$')
    .replace(/³/g, '$^3$')
    .replace(/≤/g, '$\\leq$')
    .replace(/≥/g, '$\\geq$')
    .replace(/≈/g, '$\\approx$')
    .replace(/→/g, '$\\rightarrow$')
    .replace(/↑/g, '$\\uparrow$')
    .replace(/↓/g, '$\\downarrow$')
    .replace(/—/g, '---');

  return text;
}

/**
 * Gera tabela LaTeX compatível com `\usepackage{booktabs}`.
 */
export function buildLatexTable(table: ScientificTableData): string {
  const colCount = table.headers.length;
  const alignments =
    table.alignments && table.alignments.length === colCount
      ? table.alignments
      : table.headers.map((_, idx) => (idx === 0 ? 'l' : 'r'));

  const colSpec = alignments.join('');
  const headerLine = table.headers.map(escapeLatexCell).join(' & ');
  const bodyLines = table.rows.map(
    (row) => `    ${row.map(escapeLatexCell).join(' & ')} \\\\`,
  );

  const lines: string[] = [
    '\\begin{table}[htbp]',
    '  \\centering',
    `  \\caption{${escapeLatexCell(table.caption)}}`,
    `  \\label{${table.label}}`,
    `  \\begin{tabular}{${colSpec}}`,
    '    \\toprule',
    `    ${headerLine} \\\\`,
    '    \\midrule',
    ...bodyLines,
    '    \\bottomrule',
    '  \\end{tabular}',
  ];

  if (table.notes && table.notes.length > 0) {
    const joinedNotes = table.notes.map(escapeLatexCell).join(' ');
    lines.push(`  \\par\\vspace{4pt}{\\footnotesize Nota: ${joinedNotes}}`);
  }

  lines.push('\\end{table}');
  return lines.join('\n');
}

function sanitizeTsvCell(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, ' ').trim();
}

/**
 * Gera tabela delimitada por tabulação (`\t`) e quebra de linha (`\n`)
 * preservando vírgula decimal pt-BR e símbolos Unicode para colar direto no Word/Excel.
 */
export function buildTsvTable(table: ScientificTableData): string {
  const headerLine = table.headers.map(sanitizeTsvCell).join('\t');
  const rowLines = table.rows.map((row) =>
    row.map(sanitizeTsvCell).join('\t'),
  );
  return [headerLine, ...rowLines].join('\n');
}
