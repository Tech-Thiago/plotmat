import {
  Activity,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Moon,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  inspectRawFile,
  parseTabularData,
  type RawInput,
} from './core/parser/index.ts';
import type { AnalysisWarning } from './core/types/index.ts';
import {
  computeCrossSectionAreaMm2,
  validateGaugeLengthMm,
  type ForceUnit,
  type LengthUnit,
  type StrainUnit,
  type StressUnit,
} from './core/units/index.ts';
import type { ExportMeta } from './core/export/index.ts';
import { listTechniques } from './modules/registry.ts';
import {
  defaultTensileParams,
  tensileModule,
  type TensileInput,
  type TensileParams,
  type TensileResult,
} from './modules/tensile/index.ts';
import { useTheme } from './hooks/useTheme.ts';
import {
  DEFAULT_PUBLICATION_CONFIG,
  ExportPanel,
  type PublicationPlotConfig,
} from './components/export/index.ts';
import {
  PlotToolbar,
  TensilePlotSvg,
  type PlotDisplayOptions,
} from './components/plot/index.ts';
import {
  MethodologyPanel,
  ResidualsPlotSvg,
  ResultsSummary,
  WarningsPanel,
} from './components/results/index.ts';
import {
  ColumnMappingPanel,
  RawPreviewDrawer,
  SpecimenGeometryPanel,
  TreatmentPanel,
  WelcomeLanding,
  guessTensileMapping,
  type ParserOverrideState,
  type SampleDatasetPreset,
  type TensileMappingState,
} from './components/upload/index.ts';

interface DataSourceState {
  fileName: string;
  data: RawInput;
}

type BottomTabId = 'diagnostics' | 'export' | 'methodology';

const DEFAULT_MAPPING: TensileMappingState = {
  sampleName: '',
  inputMode: 'stress-strain',
  xColIndex: 0,
  yColIndex: 1,
  xUnit: 'mm/mm',
  yUnit: 'MPa',
  gaugeLength: 50,
  gaugeLengthUnit: 'mm',
  geometry: { type: 'rectangular', width: 12.5, thickness: 3.0, unit: 'mm' },
};

function buildMappingFromPreset(preset: SampleDatasetPreset): TensileMappingState {
  return {
    sampleName: preset.sampleName,
    inputMode: preset.inputMode,
    xColIndex: preset.xColumnHint,
    yColIndex: preset.yColumnHint,
    xUnit: preset.xUnit,
    yUnit: preset.yUnit,
    gaugeLength: preset.gaugeLength,
    gaugeLengthUnit: preset.gaugeLengthUnit,
    geometry: preset.geometry,
  };
}

interface SidebarSectionProps {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

function SidebarSection({
  title,
  badge,
  defaultOpen = true,
  children,
}: SidebarSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-3.5 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-[#1A2234]/60"
      >
        <span className="flex items-center gap-1.5 text-base font-semibold tracking-tight text-slate-800 dark:text-slate-100">
          {open ? (
            <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
          )}
          {title}
        </span>
        {badge && (
          <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {badge}
          </span>
        )}
      </button>
      {open && (
        <div className="border-t border-slate-200/80 p-3.5 dark:border-slate-800">
          {children}
        </div>
      )}
    </section>
  );
}

export function App() {
  const { isDark, toggleTheme } = useTheme();
  const techniques = useMemo(() => listTechniques(), []);
  const [selectedTechniqueId, setSelectedTechniqueId] = useState<string>(
    techniques[0]?.id ?? 'tensile',
  );

  const svgRef = useRef<SVGSVGElement>(null);
  const filePickerRef = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<DataSourceState | null>(null);
  const [parserOverrides, setParserOverrides] = useState<ParserOverrideState>({});
  const [mapping, setMapping] = useState<TensileMappingState>(DEFAULT_MAPPING);
  const [params, setParams] = useState<TensileParams>(defaultTensileParams);
  const [displayOptions, setDisplayOptions] = useState<PlotDisplayOptions>({
    strainUnit: 'mm/mm',
    showGrid: true,
    showRawCurve: true,
    showOffsetLine: true,
    showUtsMarker: true,
    showFractureMarker: true,
    showDataPoints: false,
    showElasticInset: false,
    insetPosition: 'bottom-right',
  });
  const [publicationConfig, setPublicationConfig] =
    useState<PublicationPlotConfig>(DEFAULT_PUBLICATION_CONFIG);
  const [brushNotice, setBrushNotice] = useState<AnalysisWarning | null>(null);
  const [activeTab, setActiveTab] = useState<BottomTabId>('diagnostics');

  const rawPreview = useMemo(
    () =>
      source
        ? inspectRawFile(source.data, { fileName: source.fileName })
        : null,
    [source],
  );

  const parsedTable = useMemo(
    () =>
      source
        ? parseTabularData(source.data, {
            fileName: source.fileName,
            delimiter: parserOverrides.delimiter,
            decimalSeparator: parserOverrides.decimalSeparator,
            dataStartRowIndex: parserOverrides.dataStartRowIndex,
          })
        : null,
    [source, parserOverrides],
  );

  const columnCount = parsedTable?.columns.length ?? 0;
  const effectiveXIndex = mapping.xColIndex < columnCount ? mapping.xColIndex : 0;
  const effectiveYIndex =
    mapping.yColIndex < columnCount
      ? mapping.yColIndex
      : Math.min(1, Math.max(0, columnCount - 1));

  const effectiveMapping: TensileMappingState = useMemo(
    () => ({
      ...mapping,
      xColIndex: effectiveXIndex,
      yColIndex: effectiveYIndex,
    }),
    [mapping, effectiveXIndex, effectiveYIndex],
  );

  const { tensileResult, computeError } = useMemo<{
    tensileResult: TensileResult | null;
    computeError: AnalysisWarning | null;
  }>(() => {
    if (!parsedTable || !source) {
      return { tensileResult: null, computeError: null };
    }
    if (parsedTable.rowCount < 3 || parsedTable.columns.length === 0) {
      return {
        tensileResult: null,
        computeError: {
          level: 'error',
          code: 'INSUFFICIENT_DATA_ROWS',
          message:
            'São necessárias pelo menos 3 linhas numéricas válidas para executar a análise.',
        },
      };
    }

    const xCol = parsedTable.columns[effectiveXIndex];
    const yCol = parsedTable.columns[effectiveYIndex];
    if (!xCol || !yCol) {
      return {
        tensileResult: null,
        computeError: {
          level: 'error',
          code: 'INVALID_COLUMN_MAPPING',
          message: 'Selecione colunas válidas para os eixos X e Y.',
        },
      };
    }

    const tensileInput: TensileInput =
      effectiveMapping.inputMode === 'force-displacement'
        ? {
            inputMode: 'force-displacement',
            rawX: xCol.values,
            rawY: yCol.values,
            xUnit: effectiveMapping.xUnit as LengthUnit,
            yUnit: effectiveMapping.yUnit as ForceUnit,
            specimen: {
              gaugeLength: effectiveMapping.gaugeLength,
              gaugeLengthUnit: effectiveMapping.gaugeLengthUnit,
              geometry: effectiveMapping.geometry,
            },
            sampleName: effectiveMapping.sampleName.trim() || source.fileName,
          }
        : {
            inputMode: 'stress-strain',
            rawX: xCol.values,
            rawY: yCol.values,
            xUnit: effectiveMapping.xUnit as StrainUnit,
            yUnit: effectiveMapping.yUnit as StressUnit,
            sampleName: effectiveMapping.sampleName.trim() || source.fileName,
          };

    try {
      const result = tensileModule.compute(tensileInput, params);
      return { tensileResult: result, computeError: null };
    } catch (err) {
      return {
        tensileResult: null,
        computeError: {
          level: 'error',
          code: 'COMPUTATION_ERROR',
          message:
            err instanceof Error
              ? err.message
              : 'Erro inesperado durante o cálculo mecânico.',
        },
      };
    }
  }, [parsedTable, source, effectiveXIndex, effectiveYIndex, effectiveMapping, params]);

  const combinedWarnings = useMemo<AnalysisWarning[]>(() => {
    const list: AnalysisWarning[] = [...(parsedTable?.warnings ?? [])];
    if (tensileResult) {
      list.push(...tensileResult.warnings);
    }
    if (brushNotice) {
      list.push(brushNotice);
    }
    if (computeError) {
      list.push(computeError);
    }
    return list;
  }, [parsedTable?.warnings, tensileResult, brushNotice, computeError]);

  const handleFileLoaded = (fileName: string, buffer: ArrayBuffer) => {
    setSource({ fileName, data: buffer });
    setParserOverrides({});
    setBrushNotice(null);
    setParams({ ...defaultTensileParams });

    const table = parseTabularData(buffer, { fileName });
    const guessed = guessTensileMapping(table);
    const cleanSampleName = fileName.replace(/\.[^.]+$/, '');
    setMapping((prev) => ({
      ...prev,
      sampleName: cleanSampleName,
      inputMode: guessed.inputMode,
      xColIndex: guessed.xColIndex,
      yColIndex: guessed.yColIndex,
      xUnit: guessed.xUnit,
      yUnit: guessed.yUnit,
    }));
    setPublicationConfig((prev) => ({ ...prev, title: cleanSampleName }));
    setDisplayOptions((prev) => ({
      ...prev,
      strainUnit: guessed.xUnit === '%' ? '%' : 'mm/mm',
    }));
  };

  const handleSelectSample = (preset: SampleDatasetPreset) => {
    setSource({ fileName: preset.fileName, data: preset.rawText });
    setParserOverrides({});
    setBrushNotice(null);
    setMapping(buildMappingFromPreset(preset));
    setPublicationConfig((prev) => ({ ...prev, title: preset.sampleName }));
    setParams({
      ...defaultTensileParams,
      ...preset.recommendedParams,
    });
    setDisplayOptions((prev) => ({
      ...prev,
      strainUnit: preset.xUnit === '%' ? '%' : 'mm/mm',
    }));
  };

  const handleChangeDisplayElasticRange = (
    nextDisplayRange: [number, number] | null,
  ) => {
    setBrushNotice(null);
    if (nextDisplayRange === null) {
      setParams((prev) => ({ ...prev, elasticRange: null }));
      return;
    }

    const rMin = Math.min(nextDisplayRange[0], nextDisplayRange[1]);
    const rMax = Math.max(nextDisplayRange[0], nextDisplayRange[1]);

    if (tensileResult) {
      const countInRange = tensileResult.processedSeries.x.filter(
        (x) => x >= rMin && x <= rMax,
      ).length;
      if (countInRange < 3) {
        setBrushNotice({
          level: 'warning',
          code: 'BRUSH_RANGE_TOO_NARROW',
          message:
            'O trecho selecionado no gráfico contém menos de 3 pontos; arraste uma faixa maior para atualizar o módulo elástico.',
        });
        return;
      }
    }

    const shift =
      params.toeCorrection && tensileResult ? tensileResult.toeShiftStrain : 0;

    setParams((prev) => ({
      ...prev,
      elasticRange: [rMin + shift, rMax + shift],
    }));
  };

  const displayElasticRangeMmMm: [number, number] | null = tensileResult
    ? tensileResult.elasticFit.range
    : params.elasticRange;

  const exportMeta: ExportMeta | null = useMemo(() => {
    if (!parsedTable) return null;
    let areaMm2: number | undefined;
    let gaugeLengthMm: number | undefined;
    if (effectiveMapping.inputMode === 'force-displacement') {
      try {
        areaMm2 = computeCrossSectionAreaMm2(effectiveMapping.geometry);
      } catch {
        areaMm2 = undefined;
      }
      try {
        gaugeLengthMm = validateGaugeLengthMm(
          effectiveMapping.gaugeLength,
          effectiveMapping.gaugeLengthUnit,
        );
      } catch {
        gaugeLengthMm = undefined;
      }
    }

    return {
      fileName: parsedTable.fileName,
      sampleName: effectiveMapping.sampleName.trim() || parsedTable.fileName,
      encoding: parsedTable.encoding,
      techniqueId: tensileModule.id,
      techniqueName: tensileModule.name,
      inputMode: effectiveMapping.inputMode,
      specimen:
        effectiveMapping.inputMode === 'force-displacement'
          ? {
              gaugeLength: effectiveMapping.gaugeLength,
              gaugeLengthUnit: effectiveMapping.gaugeLengthUnit,
              gaugeLengthMm,
              geometry: effectiveMapping.geometry,
              crossSectionAreaMm2: areaMm2,
            }
          : undefined,
      parserWarnings: parsedTable.warnings,
      methodology: tensileModule.methodology,
    };
  }, [parsedTable, effectiveMapping]);

  const hasRawBackgroundAvailable =
    params.smoothing.enabled || params.toeCorrection;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0F19] dark:text-slate-100">
      {/* Header fixo e compacto */}
      <header className="sticky top-0 z-30 h-15 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#111827]/95">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600/10 text-blue-600 dark:bg-sky-400/10 dark:text-sky-400">
                <Activity className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-2.5">
                <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  PlotMat
                </h1>
                <span className="hidden text-[13px] font-medium text-slate-600 sm:inline dark:text-slate-300">
                  Caracterização de Materiais
                </span>
              </div>
            </div>

            <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-800" />

            <label className="flex items-center gap-2">
              <span className="hidden text-[13px] font-medium text-slate-600 sm:inline dark:text-slate-300">
                Técnica:
              </span>
              <select
                value={selectedTechniqueId}
                onChange={(e) => setSelectedTechniqueId(e.target.value)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm leading-snug font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                {techniques.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              title="Processamento 100% local no navegador — seus dados não saem desta máquina"
              className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-3 py-1 text-xs font-medium text-emerald-800 md:inline-flex dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>100% local</span>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="mx-auto max-w-[1440px] px-4 py-4">
        {!source || !rawPreview || !parsedTable ? (
          <WelcomeLanding
            onFileLoaded={handleFileLoaded}
            onSelectSample={handleSelectSample}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
            {/* Sidebar esquerda: controle compacto */}
            <aside className="space-y-3">
              <SidebarSection
                title="Arquivo & Mapeamento"
                badge={`${parsedTable.rowCount}×${parsedTable.columns.length}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {parsedTable.fileName}
                      </div>
                      <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                        {parsedTable.encoding} · {(rawPreview.fileSizeBytes / 1024).toFixed(1).replace('.', ',')} KB
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => filePickerRef.current?.click()}
                        title="Carregar outro arquivo .csv ou .txt"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        Trocar
                      </button>
                      <button
                        type="button"
                        onClick={() => setSource(null)}
                        title="Voltar à tela inicial e exemplos"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <input
                        ref={filePickerRef}
                        type="file"
                        accept=".csv,.txt,text/csv,text/plain"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void file.arrayBuffer().then((buf) => {
                              handleFileLoaded(file.name, buf);
                            });
                          }
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>

                  <RawPreviewDrawer
                    preview={rawPreview}
                    overrides={parserOverrides}
                    onChangeOverrides={(next) => {
                      setBrushNotice(null);
                      setParserOverrides(next);
                    }}
                  />

                  <ColumnMappingPanel
                    columns={parsedTable.columns}
                    mapping={effectiveMapping}
                    onChangeMapping={(next) => {
                      setBrushNotice(null);
                      setMapping(next);
                    }}
                  />
                </div>
              </SidebarSection>

              <SidebarSection
                title="Geometria"
                badge={
                  effectiveMapping.inputMode === 'force-displacement'
                    ? 'L₀ / A₀'
                    : 'Opcional'
                }
                defaultOpen={effectiveMapping.inputMode === 'force-displacement'}
              >
                <SpecimenGeometryPanel
                  mapping={effectiveMapping}
                  onChangeMapping={(next) => {
                    setBrushNotice(null);
                    setMapping(next);
                  }}
                />
              </SidebarSection>

              <SidebarSection title="Tratamento & Ajuste">
                <TreatmentPanel
                  params={params}
                  strainUnit={displayOptions.strainUnit}
                  displayElasticRangeMmMm={displayElasticRangeMmMm}
                  onChangeParams={(next) => {
                    setBrushNotice(null);
                    setParams(next);
                  }}
                  onChangeDisplayElasticRange={handleChangeDisplayElasticRange}
                />
              </SidebarSection>
            </aside>

            {/* Bancada principal (direita) */}
            <div className="min-w-0 space-y-3.5">
              {/* 1. Faixa superior de KPIs */}
              {tensileResult && (
                <ResultsSummary
                  result={tensileResult}
                  strainUnit={displayOptions.strainUnit}
                  yieldOffset={params.yieldOffset}
                />
              )}

              {/* 2. Card do Gráfico Principal (folha branca preservada no dark mode) */}
              <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                <PlotToolbar
                  displayOptions={displayOptions}
                  hasRawBackgroundAvailable={hasRawBackgroundAvailable}
                  onChangeDisplayOptions={setDisplayOptions}
                />

                <div className="p-3 sm:p-4">
                  {tensileResult ? (
                    <>
                      <div className="overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
                        <TensilePlotSvg
                          ref={svgRef}
                          result={tensileResult}
                          params={params}
                          displayOptions={displayOptions}
                          onElasticRangeBrush={handleChangeDisplayElasticRange}
                          title={publicationConfig.title}
                          legendLabel={publicationConfig.legendLabel}
                          fontSizePt={publicationConfig.fontSizePt}
                          widthMm={publicationConfig.widthMm}
                          heightMm={publicationConfig.heightMm}
                        />
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300">
                          Prévia fiel à exportação
                        </span>
                        <span>
                          Arraste horizontalmente sobre o gráfico para ajustar o trecho elástico.
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/50 dark:text-slate-300">
                      Não foi possível gerar o gráfico com os dados ou parâmetros atuais. Verifique os avisos na aba de Diagnóstico.
                    </div>
                  )}
                </div>
              </section>

              {/* 3. Abas inferiores */}
              <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                <div
                  role="tablist"
                  aria-label="Ferramentas complementares da análise"
                  className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                >
                  {(
                    [
                      {
                        id: 'diagnostics',
                        label: `Resíduos & Diagnóstico (${combinedWarnings.length})`,
                      },
                      { id: 'export', label: 'Exportar' },
                      { id: 'methodology', label: 'Metodologia & Normas' },
                    ] as const
                  ).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative px-4 py-2.5 text-base font-semibold transition-colors ${
                          active
                            ? 'border-b-2 border-blue-600 text-blue-700 dark:border-sky-400 dark:text-sky-400'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="p-4">
                  {activeTab === 'diagnostics' && (
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                      {tensileResult && (
                        <ResidualsPlotSvg
                          elasticFit={tensileResult.elasticFit}
                          strainUnit={displayOptions.strainUnit}
                          isDark={isDark}
                        />
                      )}
                      <div className={tensileResult ? '' : 'xl:col-span-2'}>
                        <WarningsPanel warnings={combinedWarnings} />
                      </div>
                    </div>
                  )}

                  {activeTab === 'export' &&
                    (tensileResult && exportMeta ? (
                      <ExportPanel
                        svgRef={svgRef}
                        result={tensileResult}
                        params={params}
                        meta={exportMeta}
                        config={publicationConfig}
                        onChangeConfig={setPublicationConfig}
                      />
                    ) : (
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        Corrija os erros de entrada/parâmetros para habilitar a exportação da figura e dos dados.
                      </p>
                    ))}

                  {activeTab === 'methodology' && (
                    <MethodologyPanel methodology={tensileModule.methodology} />
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
