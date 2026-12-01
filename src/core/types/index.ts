/**
 * Contratos centrais da plataforma de análise científica e plotagem
 * para Engenharia de Materiais.
 *
 * Este módulo define exclusivamente tipos e interfaces compartilhados entre:
 * - núcleo de leitura e parsing (`src/core/parser`)
 * - conversão e normalização de unidades (`src/core/units`)
 * - ajustes e métricas estatísticas (`src/core/math`)
 * - módulos de técnicas experimentais (`src/modules/*`)
 */

/**
 * Nível de severidade de um aviso emitido durante leitura, validação ou cálculo.
 */
export type WarningLevel = 'info' | 'warning' | 'error';

/**
 * Aviso estruturado gerado pelo parser, validadores ou módulos de análise.
 */
export interface AnalysisWarning {
  /** Severidade do aviso. */
  level: WarningLevel;
  /** Código identificador estável (ex.: `MIXED_DECIMAL_SEPARATOR`). */
  code: string;
  /** Mensagem clara e acionável em português para exibição ao usuário. */
  message: string;
  /** Número da linha de origem (base 1), quando aplicável. */
  lineNumber?: number;
  /** Detalhes técnicos opcionais para depuração ou inspeção. */
  details?: string;
}

/**
 * Delimitador de colunas detectado ou configurado para arquivos tabulares.
 */
export type DetectedDelimiter = ',' | ';' | '\t' | 'whitespace';

/**
 * Separador decimal detectado ou configurado para valores numéricos.
 */
export type DecimalSeparator = '.' | ',';

/**
 * Pré-visualização bruta de um arquivo tabular antes da conversão completa
 * em matriz numérica.
 */
export interface RawFilePreview {
  /** Nome original do arquivo carregado. */
  fileName: string;
  /** Tamanho do arquivo em bytes. */
  fileSizeBytes: number;
  /** Codificação de caracteres detectada (ex.: `UTF-8`, `ISO-8859-1`). */
  encoding: string;
  /** Primeiras linhas brutas do arquivo para inspeção do cabeçalho e formato. */
  rawLines: string[];
  /** Quantidade total de linhas encontradas no arquivo. */
  totalLines: number;
  /** Linhas de metadados de cabeçalho ignoradas antes da tabela numérica. */
  headerMetadata: string[];
  /** Índice (base 0) da linha onde começam os dados numéricos. */
  dataStartRowIndex: number;
  /** Delimitador de colunas identificado automaticamente. */
  detectedDelimiter: DetectedDelimiter;
  /** Separador decimal identificado automaticamente. */
  detectedDecimalSeparator: DecimalSeparator;
  /** Avisos gerados durante a inspeção inicial do arquivo. */
  warnings: AnalysisWarning[];
}

/**
 * Coluna numérica extraída de um arquivo tabular.
 */
export interface ParsedColumn {
  /** Índice posicional da coluna (base 0). */
  index: number;
  /** Rótulo da coluna extraído do cabeçalho ou gerado automaticamente. */
  name: string;
  /** Unidade detectada no cabeçalho da coluna, quando presente (ex.: `MPa`, `mm`, `N`). */
  unit?: string;
  /** Vetor numérico correspondente aos valores válidos da coluna. */
  values: number[];
}

/**
 * Tabela numérica estruturada resultante do parsing completo do arquivo.
 */
export interface ParsedTable {
  /** Nome original do arquivo de origem. */
  fileName: string;
  /** Metadados das colunas e seus vetores numéricos. */
  columns: ParsedColumn[];
  /** Linhas numéricas consolidadas (cada sub-array segue a ordem de `columns`). */
  rows: number[][];
  /** Quantidade total de linhas numéricas válidas. */
  rowCount: number;
  /** Linhas de cabeçalho ou metadados instrumentais preservadas fora da matriz numérica. */
  headerMetadata: string[];
  /** Delimitador de colunas efetivamente utilizado no parsing. */
  detectedDelimiter: DetectedDelimiter;
  /** Separador decimal efetivamente utilizado no parsing. */
  detectedDecimalSeparator: DecimalSeparator;
  /** Codificação de caracteres utilizada na decodificação do arquivo. */
  encoding: string;
  /** Avisos emitidos durante a leitura e conversão numérica. */
  warnings: AnalysisWarning[];
}

/**
 * Série bidimensional pronta para plotagem e processamento matemático.
 */
export interface SeriesData {
  /** Identificador opcional da série. */
  id?: string;
  /** Nome legível da série (ex.: nome do corpo de prova). */
  name?: string;
  /** Valores do eixo horizontal (variável independente). */
  x: number[];
  /** Valores do eixo vertical (variável dependente). */
  y: number[];
  /** Rótulo descritivo do eixo X (ex.: `Deformação`). */
  xLabel: string;
  /** Rótulo descritivo do eixo Y (ex.: `Tensão de Engenharia`). */
  yLabel: string;
  /** Unidade física do eixo X (ex.: `mm/mm`, `%`, `nm`). */
  xUnit: string;
  /** Unidade física do eixo Y (ex.: `MPa`, `GPa`, `u.a.`). */
  yUnit: string;
}

/**
 * Ponto individual de resíduo produzido por um ajuste matemático.
 */
export interface ResidualPoint {
  /** Coordenada X avaliada. */
  x: number;
  /** Valor experimental observado em Y. */
  yObserved: number;
  /** Valor predito pelo modelo ajustado em Y. */
  yPredicted: number;
  /** Resíduo definido como `yObserved - yPredicted`. */
  residual: number;
}

/**
 * Resultado completo de um ajuste linear por mínimos quadrados ($y = ax + b$).
 */
export interface LinearFitResult {
  /** Coeficiente angular (inclinação $a$). */
  slope: number;
  /** Coeficiente linear (intercepto $b$). */
  intercept: number;
  /** Erro padrão associado à inclinação estimada. */
  slopeStandardError: number;
  /** Coeficiente de determinação ($R^2$). */
  r2: number;
  /** Raiz do erro quadrático médio (RMSE). */
  rmse: number;
  /** Lista de pontos de resíduo no intervalo ajustado. */
  residuals: ResidualPoint[];
  /** Intervalo `[xMin, xMax]` do domínio efetivamente utilizado no ajuste. */
  range: [number, number];
  /** Quantidade de pontos considerados no ajuste. */
  pointCount: number;
}

/**
 * Fórmula matemática documentada para exibição científica e auditoria metodológica.
 */
export interface MethodologyFormula {
  /** Nome ou grandeza calculada pela fórmula. */
  name: string;
  /** Representação legível em texto simples (ex.: `sigma = F / A0`). */
  expressionText: string;
  /** Representação em LaTeX para renderização matemática (ex.: `\\sigma = \\frac{F}{A_0}`). */
  latex: string;
  /** Explicação breve das variáveis envolvidas. */
  description?: string;
}

/**
 * Referência normativa ou bibliográfica associada a uma técnica experimental.
 */
export interface MethodologyReference {
  /** Código da norma ou referência (ex.: `ASTM E8/E8M`, `ISO 6892-1`). */
  code: string;
  /** Título completo ou descrição da norma. */
  title: string;
  /** Observações sobre escopo ou versão considerada. */
  notes?: string;
}

/**
 * Norma técnica aplicada nos cálculos de uma técnica experimental.
 */
export interface AppliedStandard {
  /** Código identificador da norma (ex.: `ASTM E8 / E8M`). */
  code: string;
  /** Organização emissora (ex.: `ASTM International`, `ABNT / ISO`). */
  organization: string;
  /** Título oficial da norma. */
  title: string;
  /** Resumo curto do escopo coberto pela norma. */
  scope: string;
  /** Explicação clara de onde e como a norma é aplicada nos cálculos do PlotMat. */
  appliedInPlotMat: string;
}

/**
 * Referência bibliográfica acadêmica ou técnica de suporte à metodologia.
 */
export interface BibliographicReference {
  /** Referência completa em formato acadêmico limpo (ABNT/técnico). */
  citation: string;
  /** Nota breve indicando qual conceito ou modelo é fundamentado pela obra. */
  note?: string;
}

/**
 * Documentação metodológica transparente de um módulo de técnica.
 */
export interface MethodologyDoc {
  /** Título da metodologia apresentada. */
  title: string;
  /** Resumo objetivo do procedimento de análise. */
  summary: string;
  /** Fórmulas empregadas nos cálculos em texto simples e LaTeX. */
  formulas: MethodologyFormula[];
  /** Mapa de grandeza/símbolo para unidade adotada (ex.: `{ E: 'GPa', sigma_y: 'MPa' }`). */
  units: Record<string, string>;
  /** Hipóteses físicas e estatísticas assumidas pelo método. */
  assumptions: string[];
  /** Limitações conhecidas e condições em que o método não se aplica. */
  limitations: string[];
  /** Normas técnicas (ASTM/ISO/ABNT) e referências bibliográficas. */
  references: MethodologyReference[];
  /** Normas técnicas detalhadas com escopo e aplicação exata no PlotMat. */
  appliedStandards?: AppliedStandard[];
  /** Referências bibliográficas de fundamentação teórica e numérica. */
  bibliographicReferences?: BibliographicReference[];
}

/**
 * Contrato genérico para registrar módulos de técnicas de caracterização
 * (ex.: Ensaio de Tração, UV-Vis, DRX, FTIR) de forma desacoplada.
 *
 * @typeParam TInput Tipo dos dados de entrada exigidos pela técnica.
 * @typeParam TParams Tipo dos parâmetros configuráveis da análise.
 * @typeParam TResult Tipo do resultado estruturado retornado por `compute`.
 */
export interface TechniqueModule<TInput, TParams, TResult> {
  /** Identificador único da técnica (slug em minúsculas, ex.: `tensile`). */
  readonly id: string;
  /** Nome de exibição da técnica em português. */
  readonly name: string;
  /** Descrição curta para seleção de técnica na interface. */
  readonly shortDescription: string;
  /** Parâmetros padrão aplicados ao selecionar a técnica. */
  readonly defaultParams: TParams;
  /** Função pura de cálculo da técnica a partir de entrada e parâmetros. */
  readonly compute: (input: TInput, params: TParams) => TResult;
  /** Documentação metodológica associada aos cálculos da técnica. */
  readonly methodology: MethodologyDoc;
}

/**
 * Tipo utilitário para coleções heterogêneas de módulos de técnica no registro.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTechniqueModule = TechniqueModule<any, any, any>;
