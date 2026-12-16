import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  readScientificFile,
  SCIENTIFIC_FILE_ACCEPT,
} from './core/parser/index.ts';
import type { AnalysisWarning } from './core/types/index.ts';
import {
  computeCrossSectionAreaMm2,
  validateGaugeLengthMm,
} from './core/units/index.ts';
import type {
  BatchSpecimenExportItem,
  ExportMeta,
} from './core/export/index.ts';
import { listTechniques } from './modules/registry.ts';
import {
  ftirMethodology,
  type FtirSamplePreset,
} from './modules/ftir/index.ts';
import {
  ramanMethodology,
  type RamanSamplePreset,
} from './modules/raman/index.ts';
import {
  thermalMethodology,
  type ThermalSamplePreset,
} from './modules/thermal/index.ts';
import { tensileModule } from './modules/tensile/index.ts';
import type { UvVisSamplePreset } from './modules/uvvis/index.ts';
import {
  xrdMethodology,
  type XrdSamplePreset,
} from './modules/xrd/index.ts';
import { useTheme } from './hooks/useTheme.ts';
import { useFtirWorkspace } from './hooks/useFtirWorkspace.ts';
import { useRamanWorkspace } from './hooks/useRamanWorkspace.ts';
import { useThermalWorkspace } from './hooks/useThermalWorkspace.ts';
import {
  useTensileWorkspace,
  type SpecimenSession,
} from './hooks/useTensileWorkspace.ts';
import { useUvVisWorkspace } from './hooks/useUvVisWorkspace.ts';
import { useXrdWorkspace } from './hooks/useXrdWorkspace.ts';
import {
  DEFAULT_FTIR_PLOT_OPTIONS,
  FtirBandsTable,
  FtirExportPanel,
  FtirParamsPanel,
  FtirPlotSvg,
  FtirResultsCards,
  type FtirPlotDisplayOptions,
  type FtirPlotSeriesEntry,
} from './components/ftir/index.ts';
import {
  DEFAULT_RAMAN_PLOT_OPTIONS,
  RamanExportPanel,
  RamanParamsPanel,
  RamanPeaksTable,
  RamanPlotSvg,
  RamanResultsCards,
  type RamanPlotDisplayOptions,
  type RamanPlotSeriesEntry,
} from './components/raman/index.ts';
import {
  DEFAULT_THERMAL_PLOT_OPTIONS,
  ThermalEventsTable,
  ThermalExportPanel,
  ThermalParamsPanel,
  ThermalPlotSvg,
  ThermalResultsCards,
  type ThermalPlotDisplayOptions,
  type ThermalPlotSeriesEntry,
} from './components/thermal/index.ts';
import {
  DEFAULT_PUBLICATION_CONFIG,
  ExportPanel,
  type PublicationPlotConfig as ExportFigureConfig,
} from './components/export/index.ts';
import {
  DEFAULT_PUBLICATION_PLOT_CONFIG,
  DEFAULT_UVVIS_PLOT_CONFIG,
  PlotToolbar,
  TensilePlotSvg,
  UvVisPlot,
  type PlotDisplayOptions,
  type PlotSeriesEntry,
  type PublicationPlotConfig,
  type UvVisPlotConfig,
  type UvVisPlotSeriesEntry,
  type UvVisPlotViewMode,
} from './components/plot/index.ts';
import {
  UvVisParamsPanel,
  UvVisResultsPanel,
} from './components/uvvis/index.ts';
import {
  DEFAULT_XRD_PLOT_OPTIONS,
  XrdExportPanel,
  XrdParamsPanel,
  XrdPeaksTable,
  XrdPlotSvg,
  XrdResultsCards,
  XrdWilliamsonHallSvg,
  type XrdPlotDisplayOptions,
  type XrdPlotSeriesEntry,
} from './components/xrd/index.ts';
import {
  HollomonDiagnosticsSvg,
  MethodologyPanel,
  ReplicatesStatsPanel,
  ResidualsPlotSvg,
  ResultsSummary,
  StandardsModal,
  WarningsPanel,
} from './components/results/index.ts';
import { ConfirmDialog } from './components/ui/index.ts';
import {
  ColumnMappingPanel,
  RawPreviewDrawer,
  SpecimenGeometryPanel,
  SpecimensListPanel,
  TreatmentPanel,
  WelcomeLanding,
  type SampleDatasetPreset,
} from './components/upload/index.ts';

type BottomTabId = 'diagnostics' | 'comparison' | 'export' | 'methodology';
type XrdBottomTabId = 'peaks' | 'williamson-hall' | 'export' | 'methodology';
type FtirBottomTabId = 'bands' | 'export' | 'methodology';
type RamanBottomTabId = 'peaks' | 'export' | 'methodology';
type ThermalBottomTabId = 'events' | 'export' | 'methodology';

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

function buildExportMetaForSpecimen(specimen: SpecimenSession): ExportMeta {
  const { parsedTable, mapping } = specimen;
  let areaMm2: number | undefined;
  let gaugeLengthMm: number | undefined;
  if (mapping.inputMode === 'force-displacement') {
    try {
      areaMm2 = computeCrossSectionAreaMm2(mapping.geometry);
    } catch {
      areaMm2 = undefined;
    }
    try {
      gaugeLengthMm = validateGaugeLengthMm(
        mapping.gaugeLength,
        mapping.gaugeLengthUnit,
      );
    } catch {
      gaugeLengthMm = undefined;
    }
  }

  return {
    fileName: parsedTable.fileName,
    sampleName: specimen.name || parsedTable.fileName,
    encoding: parsedTable.encoding,
    techniqueId: tensileModule.id,
    techniqueName: tensileModule.name,
    inputMode: mapping.inputMode,
    specimen:
      mapping.inputMode === 'force-displacement'
        ? {
            gaugeLength: mapping.gaugeLength,
            gaugeLengthUnit: mapping.gaugeLengthUnit,
            gaugeLengthMm,
            geometry: mapping.geometry,
            crossSectionAreaMm2: areaMm2,
          }
        : undefined,
    parserWarnings: parsedTable.warnings,
    methodology: tensileModule.methodology,
  };
}

export function App() {
  const { isDark, toggleTheme } = useTheme();
  const techniques = useMemo(() => listTechniques(), []);
  const [selectedTechniqueId, setSelectedTechniqueId] = useState<string>(
    techniques[0]?.id ?? 'tensile',
  );
  const activeTechnique = useMemo(
    () =>
      techniques.find((tech) => tech.id === selectedTechniqueId) ??
      techniques[0] ??
      tensileModule,
    [techniques, selectedTechniqueId],
  );
  const [standardsModalOpen, setStandardsModalOpen] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);
  const xrdSvgRef = useRef<SVGSVGElement>(null);
  const ftirSvgRef = useRef<SVGSVGElement>(null);
  const ramanSvgRef = useRef<SVGSVGElement>(null);
  const thermalSvgRef = useRef<SVGSVGElement>(null);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const uvvisFilePickerRef = useRef<HTMLInputElement>(null);
  const xrdFilePickerRef = useRef<HTMLInputElement>(null);
  const ftirFilePickerRef = useRef<HTMLInputElement>(null);
  const ramanFilePickerRef = useRef<HTMLInputElement>(null);

  const workspace = useTensileWorkspace();
  const { specimens, activeSpecimen } = workspace;

  const uvvisWorkspace = useUvVisWorkspace();
  const [uvvisViewMode, setUvVisViewMode] =
    useState<UvVisPlotViewMode>('spectrum');
  const [uvvisPlotConfig, setUvVisPlotConfig] = useState<UvVisPlotConfig>(() => ({
    ...DEFAULT_UVVIS_PLOT_CONFIG,
    axisLimits: { ...DEFAULT_UVVIS_PLOT_CONFIG.axisLimits },
  }));

  const xrdWorkspace = useXrdWorkspace();
  const [xrdPlotOptions, setXrdPlotOptions] = useState<XrdPlotDisplayOptions>(
    () => ({
      ...DEFAULT_XRD_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_XRD_PLOT_OPTIONS.axisLimits },
    }),
  );
  const [xrdActiveTab, setXrdActiveTab] = useState<XrdBottomTabId>('peaks');

  const ftirWorkspace = useFtirWorkspace();
  const [ftirPlotOptions, setFtirPlotOptions] =
    useState<FtirPlotDisplayOptions>(() => ({
      ...DEFAULT_FTIR_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_FTIR_PLOT_OPTIONS.axisLimits },
    }));
  const [ftirActiveTab, setFtirActiveTab] = useState<FtirBottomTabId>('bands');

  const ramanWorkspace = useRamanWorkspace();
  const [ramanPlotOptions, setRamanPlotOptions] =
    useState<RamanPlotDisplayOptions>(() => ({
      ...DEFAULT_RAMAN_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_RAMAN_PLOT_OPTIONS.axisLimits },
    }));
  const [ramanActiveTab, setRamanActiveTab] =
    useState<RamanBottomTabId>('peaks');

  const thermalWorkspace = useThermalWorkspace();
  const [thermalPlotOptions, setThermalPlotOptions] =
    useState<ThermalPlotDisplayOptions>(() => ({
      ...DEFAULT_THERMAL_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_THERMAL_PLOT_OPTIONS.axisLimits },
    }));
  const [thermalActiveTab, setThermalActiveTab] =
    useState<ThermalBottomTabId>('events');

  const isUvVis = selectedTechniqueId === 'uvvis';
  const isXrd = selectedTechniqueId === 'xrd';
  const isFtir = selectedTechniqueId === 'ftir';
  const isRaman = selectedTechniqueId === 'raman';
  const isThermal = selectedTechniqueId === 'thermal';
  const activeSessionCount = isUvVis
    ? uvvisWorkspace.specimens.length
    : isXrd
      ? xrdWorkspace.specimens.length
      : isFtir
        ? ftirWorkspace.specimens.length
        : isRaman
          ? ramanWorkspace.specimens.length
          : isThermal
            ? thermalWorkspace.specimens.length
            : specimens.length;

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
    showTrueCurve: false,
    showHollomonFit: false,
  });
  const [publicationConfig, setPublicationConfig] =
    useState<ExportFigureConfig>(DEFAULT_PUBLICATION_CONFIG);
  const [finePublicationConfig, setFinePublicationConfig] =
    useState<PublicationPlotConfig>(DEFAULT_PUBLICATION_PLOT_CONFIG);
  const [brushNotice, setBrushNotice] = useState<AnalysisWarning | null>(null);
  const [activeTab, setActiveTab] = useState<BottomTabId>('diagnostics');
  const [confirmNewSessionOpen, setConfirmNewSessionOpen] = useState(false);

  const handleRequestNewSession = () => {
    if (activeSessionCount === 0) return;
    setConfirmNewSessionOpen(true);
  };

  const handleConfirmNewSession = () => {
    if (isUvVis) {
      uvvisWorkspace.clearAllSpecimens();
      setUvVisPlotConfig({
        ...DEFAULT_UVVIS_PLOT_CONFIG,
        axisLimits: { ...DEFAULT_UVVIS_PLOT_CONFIG.axisLimits },
      });
      setUvVisViewMode('spectrum');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isXrd) {
      xrdWorkspace.clearAllSpecimens();
      setXrdPlotOptions({
        ...DEFAULT_XRD_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_XRD_PLOT_OPTIONS.axisLimits },
      });
      setXrdActiveTab('peaks');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isFtir) {
      ftirWorkspace.clearAllSpecimens();
      setFtirPlotOptions({
        ...DEFAULT_FTIR_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_FTIR_PLOT_OPTIONS.axisLimits },
      });
      setFtirActiveTab('bands');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isRaman) {
      ramanWorkspace.clearAllSpecimens();
      setRamanPlotOptions({
        ...DEFAULT_RAMAN_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_RAMAN_PLOT_OPTIONS.axisLimits },
      });
      setRamanActiveTab('peaks');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isThermal) {
      thermalWorkspace.clearAllSpecimens();
      setThermalPlotOptions({
        ...DEFAULT_THERMAL_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_THERMAL_PLOT_OPTIONS.axisLimits },
      });
      setThermalActiveTab('events');
      setConfirmNewSessionOpen(false);
      return;
    }

    workspace.clearAllSpecimens();
    setFinePublicationConfig({
      ...DEFAULT_PUBLICATION_PLOT_CONFIG,
      axisLimits: { ...DEFAULT_PUBLICATION_PLOT_CONFIG.axisLimits },
    });
    setPublicationConfig({ ...DEFAULT_PUBLICATION_CONFIG });
    setBrushNotice(null);
    setActiveTab('diagnostics');
    setConfirmNewSessionOpen(false);
  };

  const handleUvVisFilesAdded = async (files: File[]) => {
    const wasEmpty = uvvisWorkspace.specimens.length === 0;
    const added = await uvvisWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setUvVisPlotConfig((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? 'Espectroscopia UV-Vis — Comparativo'
            : first.name,
        axisLimits: { ...DEFAULT_UVVIS_PLOT_CONFIG.axisLimits },
      }));
      setUvVisViewMode('spectrum');
    }
  };

  const handleSelectUvVisSample = (preset: UvVisSamplePreset) => {
    const created = uvvisWorkspace.loadSamplePreset(preset);
    setUvVisViewMode(preset.recommendedParams.taucEnabled ? 'tauc' : 'spectrum');
    setUvVisPlotConfig((prev) => ({
      ...prev,
      title: created.name,
      axisLimits: { ...DEFAULT_UVVIS_PLOT_CONFIG.axisLimits },
    }));
  };

  const handleSelectUvVisBatch = () => {
    uvvisWorkspace.loadDemoBatch();
    setUvVisViewMode('spectrum');
    setUvVisPlotConfig((prev) => ({
      ...prev,
      title: 'Lote ZnO (400–600 °C)',
      axisLimits: { ...DEFAULT_UVVIS_PLOT_CONFIG.axisLimits },
    }));
  };

  const uvvisPlotSeries: UvVisPlotSeriesEntry[] = useMemo(
    () =>
      uvvisWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === uvvisWorkspace.activeSpecimen?.id,
        })),
    [uvvisWorkspace.specimens, uvvisWorkspace.activeSpecimen?.id],
  );

  const handleXrdFilesAdded = async (files: File[]) => {
    const wasEmpty = xrdWorkspace.specimens.length === 0;
    const added = await xrdWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setXrdPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? 'Difração de Raios X — Comparativo'
            : first.name,
        axisLimits: { ...DEFAULT_XRD_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectXrdSample = (preset: XrdSamplePreset) => {
    const created = xrdWorkspace.loadSamplePreset(preset);
    setXrdPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'overlay',
      title: created.name,
      axisLimits: { ...DEFAULT_XRD_PLOT_OPTIONS.axisLimits },
    }));
    setXrdActiveTab('peaks');
  };

  const handleSelectXrdBatch = () => {
    xrdWorkspace.loadDemoBatch();
    setXrdPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'stacked',
      title: 'ZnO — Evolução Térmica (300–700 °C)',
      axisLimits: { ...DEFAULT_XRD_PLOT_OPTIONS.axisLimits },
    }));
    setXrdActiveTab('peaks');
  };

  const xrdPlotSeries: XrdPlotSeriesEntry[] = useMemo(
    () =>
      xrdWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === xrdWorkspace.activeSpecimen?.id,
        })),
    [xrdWorkspace.specimens, xrdWorkspace.activeSpecimen?.id],
  );

  const combinedXrdWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = xrdWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) {
      list.push(...sp.result.warnings);
    }
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [xrdWorkspace.activeSpecimen]);

  const handleFtirFilesAdded = async (files: File[]) => {
    const wasEmpty = ftirWorkspace.specimens.length === 0;
    const added = await ftirWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setFtirPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? 'Espectroscopia FTIR — Comparativo'
            : first.name,
        axisLimits: { ...DEFAULT_FTIR_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectFtirSample = (preset: FtirSamplePreset) => {
    const created = ftirWorkspace.loadSamplePreset(preset);
    setFtirPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'overlay',
      title: created.name,
      axisLimits: { ...DEFAULT_FTIR_PLOT_OPTIONS.axisLimits },
    }));
    setFtirActiveTab('bands');
  };

  const handleSelectFtirBatch = () => {
    ftirWorkspace.loadDemoBatch();
    setFtirPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'stacked',
      title: 'Polietileno Oxidado — Índice de Carbonila (0–72 h)',
      axisLimits: { ...DEFAULT_FTIR_PLOT_OPTIONS.axisLimits },
    }));
    setFtirActiveTab('bands');
  };

  const ftirPlotSeries: FtirPlotSeriesEntry[] = useMemo(
    () =>
      ftirWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === ftirWorkspace.activeSpecimen?.id,
        })),
    [ftirWorkspace.specimens, ftirWorkspace.activeSpecimen?.id],
  );

  const combinedFtirWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = ftirWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) {
      list.push(...sp.result.warnings);
    }
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [ftirWorkspace.activeSpecimen]);

  const handleRamanFilesAdded = async (files: File[]) => {
    const wasEmpty = ramanWorkspace.specimens.length === 0;
    const added = await ramanWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setRamanPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? 'Espectroscopia Raman — Comparativo'
            : first.name,
        axisLimits: { ...DEFAULT_RAMAN_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectRamanSample = (preset: RamanSamplePreset) => {
    const created = ramanWorkspace.loadSamplePreset(preset);
    setRamanPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'overlay',
      title: created.name,
      axisLimits: { ...DEFAULT_RAMAN_PLOT_OPTIONS.axisLimits },
    }));
    setRamanActiveTab('peaks');
  };

  const handleSelectRamanBatch = () => {
    ramanWorkspace.loadDemoBatch();
    setRamanPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'stacked',
      title: 'Materiais Carbonosos — Grafeno, rGO e GO',
      axisLimits: { ...DEFAULT_RAMAN_PLOT_OPTIONS.axisLimits },
    }));
    setRamanActiveTab('peaks');
  };

  const ramanPlotSeries: RamanPlotSeriesEntry[] = useMemo(
    () =>
      ramanWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === ramanWorkspace.activeSpecimen?.id,
        })),
    [ramanWorkspace.specimens, ramanWorkspace.activeSpecimen?.id],
  );

  const combinedRamanWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = ramanWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) {
      list.push(...sp.result.warnings);
    }
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [ramanWorkspace.activeSpecimen]);

  const handleThermalFilesAdded = async (files: File[]) => {
    const wasEmpty = thermalWorkspace.specimens.length === 0;
    const added = await thermalWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setThermalPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? `Análise Térmica (${first.params.mode.toUpperCase()}) — Comparativo`
            : first.name,
        axisLimits: { ...DEFAULT_THERMAL_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectThermalSample = (preset: ThermalSamplePreset) => {
    const created = thermalWorkspace.loadSamplePreset(preset);
    setThermalPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'overlay',
      title: created.name,
      axisLimits: { ...DEFAULT_THERMAL_PLOT_OPTIONS.axisLimits },
    }));
    setThermalActiveTab('events');
  };

  const thermalPlotSeries: ThermalPlotSeriesEntry[] = useMemo(
    () =>
      thermalWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === thermalWorkspace.activeSpecimen?.id,
        })),
    [thermalWorkspace.specimens, thermalWorkspace.activeSpecimen?.id],
  );

  const combinedThermalWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = thermalWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) {
      list.push(...sp.result.warnings);
    }
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [thermalWorkspace.activeSpecimen]);

  const tensileResult = activeSpecimen?.result ?? null;

  const combinedWarnings = useMemo<AnalysisWarning[]>(() => {
    if (!activeSpecimen) return [];
    const list: AnalysisWarning[] = [...activeSpecimen.parsedTable.warnings];
    if (activeSpecimen.result) {
      list.push(...activeSpecimen.result.warnings);
    }
    if (brushNotice) {
      list.push(brushNotice);
    }
    if (activeSpecimen.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: activeSpecimen.computeError,
      });
    }
    return list;
  }, [activeSpecimen, brushNotice]);

  const handleFilesAdded = async (files: File[]) => {
    const wasEmpty = specimens.length === 0;
    const added = await workspace.addFiles(files);
    if (added.length === 0) return;
    setBrushNotice(null);

    if (wasEmpty) {
      const first = added[0];
      setPublicationConfig((prev) => ({
        ...prev,
        title:
          added.length > 1 ? 'Ensaio de Tração — Comparativo' : first.name,
      }));
      setDisplayOptions((prev) => ({
        ...prev,
        strainUnit: first.mapping.xUnit === '%' ? '%' : 'mm/mm',
      }));
    }
  };

  const handleSelectSample = (preset: SampleDatasetPreset) => {
    const created = workspace.loadPreset(preset);
    setBrushNotice(null);
    setPublicationConfig((prev) => ({
      ...prev,
      title:
        created.length > 1
          ? preset.shortLabel
          : (created[0]?.name ?? preset.sampleName),
    }));
    setDisplayOptions((prev) => ({
      ...prev,
      strainUnit: preset.xUnit === '%' ? '%' : 'mm/mm',
    }));
    if (created.length > 1) {
      setActiveTab('comparison');
    }
  };

  const handleChangeDisplayElasticRange = (
    nextDisplayRange: [number, number] | null,
  ) => {
    if (!activeSpecimen) return;
    setBrushNotice(null);
    if (nextDisplayRange === null) {
      workspace.updateSpecimenParams(activeSpecimen.id, {
        ...activeSpecimen.params,
        elasticRange: null,
      });
      return;
    }

    const rMin = Math.min(nextDisplayRange[0], nextDisplayRange[1]);
    const rMax = Math.max(nextDisplayRange[0], nextDisplayRange[1]);

    if (activeSpecimen.result) {
      const countInRange = activeSpecimen.result.processedSeries.x.filter(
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
      activeSpecimen.params.toeCorrection && activeSpecimen.result
        ? activeSpecimen.result.toeShiftStrain
        : 0;

    workspace.updateSpecimenParams(activeSpecimen.id, {
      ...activeSpecimen.params,
      elasticRange: [rMin + shift, rMax + shift],
    });
  };

  const displayElasticRangeMmMm: [number, number] | null = activeSpecimen
    ? (activeSpecimen.result?.elasticFit.range ??
      activeSpecimen.params.elasticRange)
    : null;

  const exportMeta: ExportMeta | null = useMemo(
    () => (activeSpecimen ? buildExportMetaForSpecimen(activeSpecimen) : null),
    [activeSpecimen],
  );

  const visiblePlotSeries: PlotSeriesEntry[] = useMemo(
    () =>
      specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === activeSpecimen?.id,
        })),
    [specimens, activeSpecimen?.id],
  );

  const batchSpecimens: BatchSpecimenExportItem[] = useMemo(
    () =>
      specimens
        .filter((s) => s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          fileName: s.fileName,
          color: s.color,
          includeInStats: s.includeInStats,
          params: s.params,
          result: s.result!,
          meta: buildExportMetaForSpecimen(s),
        })),
    [specimens],
  );

  const includedStatsCount = useMemo(
    () => specimens.filter((s) => s.includeInStats && s.result !== null).length,
    [specimens],
  );

  const hasRawBackgroundAvailable = Boolean(
    activeSpecimen &&
      (activeSpecimen.params.smoothing.enabled ||
        activeSpecimen.params.toeCorrection ||
        activeSpecimen.params.zeroInitialLoad ||
        (activeSpecimen.mapping.inputMode === 'force-displacement' &&
          (activeSpecimen.params.machineStiffnessKnPerMm ?? 0) > 0)),
  );

  const plotResult = tensileResult ?? visiblePlotSeries[0]?.result ?? null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0F19] dark:text-slate-100">
      {/* Header fixo e compacto */}
      <header className="sticky top-0 z-30 h-15 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#111827]/95">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3 sm:gap-4">
            {activeSessionCount > 0 ? (
              <button
                type="button"
                onClick={handleRequestNewSession}
                title="Voltar à tela inicial"
                className="-ml-1.5 flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-slate-100/90 dark:hover:bg-slate-800/70"
              >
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
              </button>
            ) : (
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
            )}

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

            <button
              type="button"
              onClick={() => setStandardsModalOpen(true)}
              aria-label="Normas e Referências"
              title="Normas e Referências da técnica selecionada"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm leading-snug font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:border-sky-500/40 dark:hover:bg-slate-800 dark:hover:text-sky-300"
            >
              <BookOpen
                className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Normas e Referências</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {activeSessionCount > 0 && (
              <button
                type="button"
                onClick={handleRequestNewSession}
                aria-label="Nova sessão"
                title="Limpar amostras e voltar à tela inicial"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm leading-snug font-medium text-slate-700 transition-colors hover:border-amber-300 hover:bg-amber-50/80 hover:text-amber-800 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:border-amber-500/40 dark:hover:bg-amber-950/30 dark:hover:text-amber-300"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Nova sessão</span>
              </button>
            )}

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
      <main className="mx-auto max-w-[1440px] px-4 pt-4 pb-6">
        {isRaman ? (
          !ramanWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="raman"
              onFilesSelected={(files) => {
                void handleRamanFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectRamanSample={handleSelectRamanSample}
              onSelectRamanBatch={handleSelectRamanBatch}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              {/* Sidebar esquerda Raman */}
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={ramanWorkspace.specimens}
                  activeSpecimenId={ramanWorkspace.activeSpecimen.id}
                  onSelect={(id) => ramanWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleRamanFilesAdded(files);
                  }}
                  onCycleColor={ramanWorkspace.cycleSpecimenColor}
                  onRename={ramanWorkspace.renameSpecimen}
                  onToggleVisible={ramanWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    ramanWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemove={ramanWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Mapeamento"
                  badge={`${ramanWorkspace.activeSpecimen.parsedTable.rowCount}×${ramanWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {ramanWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {ramanWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(
                            ramanWorkspace.activeSpecimen.rawPreview
                              .fileSizeBytes / 1024
                          )
                            .toFixed(1)
                            .replace('.', ',')}{' '}
                          KB
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => ramanFilePickerRef.current?.click()}
                          title="Substituir o arquivo desta amostra"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          Trocar
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestNewSession}
                          title="Voltar à tela inicial e exemplos"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <input
                          ref={ramanFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && ramanWorkspace.activeSpecimen) {
                              const targetId = ramanWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                ramanWorkspace.replaceSpecimenFile(
                                  targetId,
                                  result.fileName,
                                  result.text,
                                  {
                                    detectedEncoding: result.detectedEncoding,
                                    fileSizeBytes: result.fileSizeBytes,
                                    warnings: result.warnings,
                                  },
                                );
                              });
                            }
                            e.target.value = '';
                          }}
                        />
                      </div>
                    </div>

                    <RawPreviewDrawer
                      preview={ramanWorkspace.activeSpecimen.rawPreview}
                      overrides={ramanWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        ramanWorkspace.updateSpecimenParseOptions(
                          ramanWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />

                    {ramanWorkspace.activeSpecimen.parsedTable.columns.length >
                      0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo X (Δν̃ cm⁻¹)
                          </span>
                          <select
                            value={ramanWorkspace.activeSpecimen.xColIndex}
                            onChange={(e) =>
                              ramanWorkspace.updateSpecimenColumns(
                                ramanWorkspace.activeSpecimen!.id,
                                Number(e.target.value),
                                ramanWorkspace.activeSpecimen!.yColIndex,
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {ramanWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </select>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (Intensidade)
                          </span>
                          <select
                            value={ramanWorkspace.activeSpecimen.yColIndex}
                            onChange={(e) =>
                              ramanWorkspace.updateSpecimenColumns(
                                ramanWorkspace.activeSpecimen!.id,
                                ramanWorkspace.activeSpecimen!.xColIndex,
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {ramanWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                      </div>
                    )}
                  </div>
                </SidebarSection>

                <RamanParamsPanel
                  params={ramanWorkspace.activeSpecimen.params}
                  detectedPeaks={
                    ramanWorkspace.activeSpecimen.result?.peaks ?? []
                  }
                  onChangeParams={(nextParams) => {
                    const prevNorm =
                      ramanWorkspace.activeSpecimen!.params.normalization;
                    if (nextParams.normalization !== prevNorm) {
                      setRamanPlotOptions((prev) => ({
                        ...prev,
                        axisLimits: {
                          ...prev.axisLimits,
                          yMin: null,
                          yMax: null,
                        },
                      }));
                    }
                    ramanWorkspace.updateSpecimenParams(
                      ramanWorkspace.activeSpecimen!.id,
                      nextParams,
                    );
                  }}
                  onApplyToAll={
                    ramanWorkspace.specimens.length >= 2
                      ? () =>
                          ramanWorkspace.applyParamsToAll(
                            ramanWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                />
              </aside>

              {/* Área principal Raman */}
              <div className="min-w-0 space-y-3.5">
                {ramanWorkspace.activeSpecimen.result && (
                  <RamanResultsCards
                    sampleName={ramanWorkspace.activeSpecimen.name}
                    result={ramanWorkspace.activeSpecimen.result}
                  />
                )}

                <RamanPlotSvg
                  ref={ramanSvgRef}
                  series={ramanPlotSeries}
                  options={ramanPlotOptions}
                  onChangeOptions={setRamanPlotOptions}
                  activeSampleName={ramanWorkspace.activeSpecimen.name}
                />

                {/* Abas inferiores de Raman */}
                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Espectroscopia Raman"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        {
                          id: 'peaks',
                          label: `Picos & Diagnóstico (${ramanWorkspace.activeSpecimen.result?.peaks.length ?? 0})`,
                        },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = ramanActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setRamanActiveTab(tab.id)}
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
                    {ramanActiveTab === 'peaks' && (
                      <div className="space-y-4">
                        {ramanWorkspace.activeSpecimen.result && (
                          <RamanPeaksTable
                            sampleName={ramanWorkspace.activeSpecimen.name}
                            result={ramanWorkspace.activeSpecimen.result}
                          />
                        )}
                        <WarningsPanel warnings={combinedRamanWarnings} />
                      </div>
                    )}

                    {ramanActiveTab === 'export' &&
                      (ramanWorkspace.activeSpecimen.result ? (
                        <RamanExportPanel
                          svgRef={ramanSvgRef}
                          sampleName={ramanWorkspace.activeSpecimen.name}
                          result={ramanWorkspace.activeSpecimen.result}
                          title={ramanPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setRamanPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os erros de entrada/parâmetros da amostra ativa
                          para habilitar a exportação.
                        </p>
                      ))}

                    {ramanActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={ramanMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isThermal ? (
          !thermalWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="thermal"
              onFilesSelected={(files) => {
                void handleThermalFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectThermalSample={handleSelectThermalSample}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              {/* Sidebar esquerda Análise Térmica (TGA / DSC) */}
              <aside>
                <ThermalParamsPanel
                  params={thermalWorkspace.activeSpecimen.params}
                  onChangeParams={(nextParams) => {
                    const prevMode =
                      thermalWorkspace.activeSpecimen!.params.mode;
                    if (nextParams.mode !== prevMode) {
                      setThermalPlotOptions((prev) => ({
                        ...prev,
                        axisLimits: {
                          ...prev.axisLimits,
                          yMin: null,
                          yMax: null,
                        },
                      }));
                    }
                    thermalWorkspace.updateSpecimenParams(
                      thermalWorkspace.activeSpecimen!.id,
                      nextParams,
                    );
                  }}
                  onApplyToAll={
                    thermalWorkspace.specimens.length >= 2
                      ? () =>
                          thermalWorkspace.applyParamsToAll(
                            thermalWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                  specimens={thermalWorkspace.specimens}
                  activeSpecimen={thermalWorkspace.activeSpecimen}
                  onSelectSpecimen={(id) =>
                    thermalWorkspace.setActiveSpecimenId(id)
                  }
                  onAddFiles={(files) => {
                    void handleThermalFilesAdded(files);
                  }}
                  onCycleColor={thermalWorkspace.cycleSpecimenColor}
                  onRenameSpecimen={thermalWorkspace.renameSpecimen}
                  onToggleVisible={thermalWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    thermalWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemoveSpecimen={thermalWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                  onRequestNewSession={handleRequestNewSession}
                  onReplaceSpecimenFile={thermalWorkspace.replaceSpecimenFile}
                  onChangeParseOptions={
                    thermalWorkspace.updateSpecimenParseOptions
                  }
                  onChangeColumns={thermalWorkspace.updateSpecimenColumns}
                />
              </aside>

              {/* Área principal Análise Térmica */}
              <div className="min-w-0 space-y-3.5">
                {thermalWorkspace.activeSpecimen.result && (
                  <ThermalResultsCards
                    sampleName={thermalWorkspace.activeSpecimen.name}
                    result={thermalWorkspace.activeSpecimen.result}
                  />
                )}

                <ThermalPlotSvg
                  ref={thermalSvgRef}
                  mode={thermalWorkspace.mode}
                  series={thermalPlotSeries}
                  options={thermalPlotOptions}
                  onChangeOptions={setThermalPlotOptions}
                  activeSampleName={thermalWorkspace.activeSpecimen.name}
                />

                {/* Abas inferiores de Análise Térmica */}
                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Análise Térmica"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        {
                          id: 'events',
                          label:
                            thermalWorkspace.mode === 'tga'
                              ? `Eventos & Diagnóstico (${thermalWorkspace.activeSpecimen.result?.tga?.steps.length ?? 0})`
                              : `Eventos & Diagnóstico (${(thermalWorkspace.activeSpecimen.result?.dsc?.glassTransitions.length ?? 0) + (thermalWorkspace.activeSpecimen.result?.dsc?.peaks.length ?? 0)})`,
                        },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = thermalActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setThermalActiveTab(tab.id)}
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
                    {thermalActiveTab === 'events' && (
                      <div className="space-y-4">
                        {thermalWorkspace.activeSpecimen.result && (
                          <ThermalEventsTable
                            sampleName={thermalWorkspace.activeSpecimen.name}
                            result={thermalWorkspace.activeSpecimen.result}
                          />
                        )}
                        <WarningsPanel warnings={combinedThermalWarnings} />
                      </div>
                    )}

                    {thermalActiveTab === 'export' &&
                      (thermalWorkspace.activeSpecimen.result ? (
                        <ThermalExportPanel
                          svgRef={thermalSvgRef}
                          sampleName={thermalWorkspace.activeSpecimen.name}
                          result={thermalWorkspace.activeSpecimen.result}
                          title={thermalPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setThermalPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os erros de entrada/parâmetros da amostra
                          ativa para habilitar a exportação.
                        </p>
                      ))}

                    {thermalActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={thermalMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isFtir ? (
          !ftirWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="ftir"
              onFilesSelected={(files) => {
                void handleFtirFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectFtirSample={handleSelectFtirSample}
              onSelectFtirBatch={handleSelectFtirBatch}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              {/* Sidebar esquerda FTIR */}
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={ftirWorkspace.specimens}
                  activeSpecimenId={ftirWorkspace.activeSpecimen.id}
                  onSelect={(id) => ftirWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleFtirFilesAdded(files);
                  }}
                  onCycleColor={ftirWorkspace.cycleSpecimenColor}
                  onRename={ftirWorkspace.renameSpecimen}
                  onToggleVisible={ftirWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    ftirWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemove={ftirWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Mapeamento"
                  badge={`${ftirWorkspace.activeSpecimen.parsedTable.rowCount}×${ftirWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {ftirWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {ftirWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(
                            ftirWorkspace.activeSpecimen.rawPreview.fileSizeBytes /
                            1024
                          )
                            .toFixed(1)
                            .replace('.', ',')}{' '}
                          KB
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => ftirFilePickerRef.current?.click()}
                          title="Substituir o arquivo desta amostra"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          Trocar
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestNewSession}
                          title="Voltar à tela inicial e exemplos"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <input
                          ref={ftirFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && ftirWorkspace.activeSpecimen) {
                              const targetId = ftirWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                ftirWorkspace.replaceSpecimenFile(
                                  targetId,
                                  result.fileName,
                                  result.text,
                                  {
                                    detectedEncoding: result.detectedEncoding,
                                    fileSizeBytes: result.fileSizeBytes,
                                    warnings: result.warnings,
                                  },
                                );
                              });
                            }
                            e.target.value = '';
                          }}
                        />
                      </div>
                    </div>

                    <RawPreviewDrawer
                      preview={ftirWorkspace.activeSpecimen.rawPreview}
                      overrides={ftirWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        ftirWorkspace.updateSpecimenParseOptions(
                          ftirWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />

                    {ftirWorkspace.activeSpecimen.parsedTable.columns.length >
                      0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo X (ν̃ cm⁻¹)
                          </span>
                          <select
                            value={ftirWorkspace.activeSpecimen.xColIndex}
                            onChange={(e) =>
                              ftirWorkspace.updateSpecimenColumns(
                                ftirWorkspace.activeSpecimen!.id,
                                Number(e.target.value),
                                ftirWorkspace.activeSpecimen!.yColIndex,
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {ftirWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </select>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (%T / A)
                          </span>
                          <select
                            value={ftirWorkspace.activeSpecimen.yColIndex}
                            onChange={(e) =>
                              ftirWorkspace.updateSpecimenColumns(
                                ftirWorkspace.activeSpecimen!.id,
                                ftirWorkspace.activeSpecimen!.xColIndex,
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {ftirWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                      </div>
                    )}
                  </div>
                </SidebarSection>

                <FtirParamsPanel
                  params={ftirWorkspace.activeSpecimen.params}
                  onChangeParams={(nextParams) => {
                    const prevDisplay =
                      ftirWorkspace.activeSpecimen!.params.displayMode;
                    if (nextParams.displayMode !== prevDisplay) {
                      setFtirPlotOptions((prev) => ({
                        ...prev,
                        axisLimits: {
                          ...prev.axisLimits,
                          yMin: null,
                          yMax: null,
                        },
                      }));
                    }
                    ftirWorkspace.updateSpecimenParams(
                      ftirWorkspace.activeSpecimen!.id,
                      nextParams,
                    );
                  }}
                  onApplyToAll={
                    ftirWorkspace.specimens.length >= 2
                      ? () =>
                          ftirWorkspace.applyParamsToAll(
                            ftirWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                />
              </aside>

              {/* Área principal FTIR */}
              <div className="min-w-0 space-y-3.5">
                {ftirWorkspace.activeSpecimen.result && (
                  <FtirResultsCards
                    sampleName={ftirWorkspace.activeSpecimen.name}
                    result={ftirWorkspace.activeSpecimen.result}
                  />
                )}

                <FtirPlotSvg
                  ref={ftirSvgRef}
                  series={ftirPlotSeries}
                  options={ftirPlotOptions}
                  onChangeOptions={setFtirPlotOptions}
                  activeSampleName={ftirWorkspace.activeSpecimen.name}
                />

                {/* Abas inferiores de FTIR */}
                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de FTIR"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        {
                          id: 'bands',
                          label: `Bandas & Diagnóstico (${ftirWorkspace.activeSpecimen.result?.bands.length ?? 0})`,
                        },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = ftirActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setFtirActiveTab(tab.id)}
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
                    {ftirActiveTab === 'bands' && (
                      <div className="space-y-4">
                        {ftirWorkspace.activeSpecimen.result && (
                          <FtirBandsTable
                            sampleName={ftirWorkspace.activeSpecimen.name}
                            result={ftirWorkspace.activeSpecimen.result}
                          />
                        )}
                        <WarningsPanel warnings={combinedFtirWarnings} />
                      </div>
                    )}

                    {ftirActiveTab === 'export' &&
                      (ftirWorkspace.activeSpecimen.result ? (
                        <FtirExportPanel
                          svgRef={ftirSvgRef}
                          sampleName={ftirWorkspace.activeSpecimen.name}
                          result={ftirWorkspace.activeSpecimen.result}
                          title={ftirPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setFtirPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os erros de entrada/parâmetros da amostra ativa para habilitar a exportação.
                        </p>
                      ))}

                    {ftirActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={ftirMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isXrd ? (
          !xrdWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="xrd"
              onFilesSelected={(files) => {
                void handleXrdFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectXrdSample={handleSelectXrdSample}
              onSelectXrdBatch={handleSelectXrdBatch}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              {/* Sidebar esquerda DRX */}
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={xrdWorkspace.specimens}
                  activeSpecimenId={xrdWorkspace.activeSpecimen.id}
                  onSelect={(id) => xrdWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleXrdFilesAdded(files);
                  }}
                  onCycleColor={xrdWorkspace.cycleSpecimenColor}
                  onRename={xrdWorkspace.renameSpecimen}
                  onToggleVisible={xrdWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    xrdWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemove={xrdWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Mapeamento"
                  badge={`${xrdWorkspace.activeSpecimen.parsedTable.rowCount}×${xrdWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {xrdWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {xrdWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(
                            xrdWorkspace.activeSpecimen.rawPreview.fileSizeBytes /
                            1024
                          )
                            .toFixed(1)
                            .replace('.', ',')}{' '}
                          KB
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => xrdFilePickerRef.current?.click()}
                          title="Substituir o arquivo desta amostra"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          Trocar
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestNewSession}
                          title="Voltar à tela inicial e exemplos"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <input
                          ref={xrdFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && xrdWorkspace.activeSpecimen) {
                              const targetId = xrdWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                xrdWorkspace.replaceSpecimenFile(
                                  targetId,
                                  result.fileName,
                                  result.text,
                                  {
                                    detectedEncoding: result.detectedEncoding,
                                    fileSizeBytes: result.fileSizeBytes,
                                    warnings: result.warnings,
                                  },
                                );
                              });
                            }
                            e.target.value = '';
                          }}
                        />
                      </div>
                    </div>

                    <RawPreviewDrawer
                      preview={xrdWorkspace.activeSpecimen.rawPreview}
                      overrides={xrdWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        xrdWorkspace.updateSpecimenParseOptions(
                          xrdWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />

                    {xrdWorkspace.activeSpecimen.parsedTable.columns.length > 0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo X (2θ)
                          </span>
                          <select
                            value={xrdWorkspace.activeSpecimen.xColIndex}
                            onChange={(e) =>
                              xrdWorkspace.updateSpecimenColumns(
                                xrdWorkspace.activeSpecimen!.id,
                                Number(e.target.value),
                                xrdWorkspace.activeSpecimen!.yColIndex,
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {xrdWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </select>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (Intensidade)
                          </span>
                          <select
                            value={xrdWorkspace.activeSpecimen.yColIndex}
                            onChange={(e) =>
                              xrdWorkspace.updateSpecimenColumns(
                                xrdWorkspace.activeSpecimen!.id,
                                xrdWorkspace.activeSpecimen!.xColIndex,
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {xrdWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                      </div>
                    )}
                  </div>
                </SidebarSection>

                <XrdParamsPanel
                  params={xrdWorkspace.activeSpecimen.params}
                  onChangeParams={(nextParams) =>
                    xrdWorkspace.updateSpecimenParams(
                      xrdWorkspace.activeSpecimen!.id,
                      nextParams,
                    )
                  }
                  onApplyToAll={
                    xrdWorkspace.specimens.length >= 2
                      ? () =>
                          xrdWorkspace.applyParamsToAll(
                            xrdWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                />
              </aside>

              {/* Área principal DRX */}
              <div className="min-w-0 space-y-3.5">
                {xrdWorkspace.activeSpecimen.result && (
                  <XrdResultsCards
                    sampleName={xrdWorkspace.activeSpecimen.name}
                    result={xrdWorkspace.activeSpecimen.result}
                  />
                )}

                <XrdPlotSvg
                  ref={xrdSvgRef}
                  series={xrdPlotSeries}
                  options={xrdPlotOptions}
                  onChangeOptions={setXrdPlotOptions}
                  activeSampleName={xrdWorkspace.activeSpecimen.name}
                />

                {/* Abas inferiores de DRX */}
                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de DRX"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        {
                          id: 'peaks',
                          label: `Picos & Diagnóstico (${xrdWorkspace.activeSpecimen.result?.peaks.length ?? 0})`,
                        },
                        {
                          id: 'williamson-hall',
                          label: 'Williamson-Hall',
                        },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = xrdActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setXrdActiveTab(tab.id)}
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
                    {xrdActiveTab === 'peaks' && (
                      <div className="space-y-4">
                        {xrdWorkspace.activeSpecimen.result && (
                          <XrdPeaksTable
                            sampleName={xrdWorkspace.activeSpecimen.name}
                            result={xrdWorkspace.activeSpecimen.result}
                          />
                        )}
                        <WarningsPanel warnings={combinedXrdWarnings} />
                      </div>
                    )}

                    {xrdActiveTab === 'williamson-hall' &&
                      (xrdWorkspace.activeSpecimen.result ? (
                        <XrdWilliamsonHallSvg
                          williamsonHall={
                            xrdWorkspace.activeSpecimen.result.williamsonHall
                          }
                          isDark={isDark}
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os erros de entrada para visualizar o gráfico de Williamson-Hall.
                        </p>
                      ))}

                    {xrdActiveTab === 'export' &&
                      (xrdWorkspace.activeSpecimen.result ? (
                        <XrdExportPanel
                          svgRef={xrdSvgRef}
                          sampleName={xrdWorkspace.activeSpecimen.name}
                          result={xrdWorkspace.activeSpecimen.result}
                          title={xrdPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setXrdPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os erros de entrada/parâmetros da amostra ativa para habilitar a exportação.
                        </p>
                      ))}

                    {xrdActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={xrdMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isUvVis ? (
          !uvvisWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="uvvis"
              onFilesSelected={(files) => {
                void handleUvVisFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectUvVisSample={handleSelectUvVisSample}
              onSelectUvVisBatch={handleSelectUvVisBatch}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={uvvisWorkspace.specimens}
                  activeSpecimenId={uvvisWorkspace.activeSpecimen.id}
                  onSelect={(id) => uvvisWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleUvVisFilesAdded(files);
                  }}
                  onCycleColor={uvvisWorkspace.cycleSpecimenColor}
                  onRename={uvvisWorkspace.renameSpecimen}
                  onToggleVisible={uvvisWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    uvvisWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemove={uvvisWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Inspeção"
                  badge={`${uvvisWorkspace.activeSpecimen.parsedTable.rowCount}×${uvvisWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {uvvisWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {uvvisWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(
                            uvvisWorkspace.activeSpecimen.rawPreview.fileSizeBytes /
                            1024
                          )
                            .toFixed(1)
                            .replace('.', ',')}{' '}
                          KB
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => uvvisFilePickerRef.current?.click()}
                          title="Substituir o arquivo desta amostra"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          Trocar
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestNewSession}
                          title="Voltar à tela inicial e exemplos"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <input
                          ref={uvvisFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && uvvisWorkspace.activeSpecimen) {
                              const targetId = uvvisWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                uvvisWorkspace.replaceSpecimenFile(
                                  targetId,
                                  result.fileName,
                                  result.text,
                                  {
                                    detectedEncoding: result.detectedEncoding,
                                    fileSizeBytes: result.fileSizeBytes,
                                    warnings: result.warnings,
                                  },
                                );
                              });
                            }
                            e.target.value = '';
                          }}
                        />
                      </div>
                    </div>

                    <RawPreviewDrawer
                      preview={uvvisWorkspace.activeSpecimen.rawPreview}
                      overrides={uvvisWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        uvvisWorkspace.updateSpecimenParseOptions(
                          uvvisWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />
                  </div>
                </SidebarSection>

                <SidebarSection title="Parâmetros & Tauc Plot">
                  <UvVisParamsPanel
                    columns={uvvisWorkspace.activeSpecimen.parsedTable.columns}
                    xColIndex={uvvisWorkspace.activeSpecimen.xColIndex}
                    yColIndex={uvvisWorkspace.activeSpecimen.yColIndex}
                    params={uvvisWorkspace.activeSpecimen.params}
                    result={uvvisWorkspace.activeSpecimen.result}
                    onChangeColumns={(nextX, nextY, autoInfer) =>
                      uvvisWorkspace.updateSpecimenColumns(
                        uvvisWorkspace.activeSpecimen!.id,
                        nextX,
                        nextY,
                        autoInfer,
                      )
                    }
                    onChangeParams={(nextParams) =>
                      uvvisWorkspace.updateSpecimenParams(
                        uvvisWorkspace.activeSpecimen!.id,
                        nextParams,
                      )
                    }
                    onApplyToAll={
                      uvvisWorkspace.specimens.length >= 2
                        ? () =>
                            uvvisWorkspace.applyParamsToAll(
                              uvvisWorkspace.activeSpecimen!.id,
                            )
                        : undefined
                    }
                  />
                </SidebarSection>
              </aside>

              <div className="min-w-0 space-y-3.5">
                <UvVisPlot
                  series={uvvisPlotSeries}
                  viewMode={uvvisViewMode}
                  onChangeViewMode={setUvVisViewMode}
                  config={uvvisPlotConfig}
                  onChangeConfig={setUvVisPlotConfig}
                  activeSampleName={uvvisWorkspace.activeSpecimen.name}
                />

                <UvVisResultsPanel
                  sampleName={uvvisWorkspace.activeSpecimen.name}
                  params={uvvisWorkspace.activeSpecimen.params}
                  result={uvvisWorkspace.activeSpecimen.result}
                  parserWarnings={
                    uvvisWorkspace.activeSpecimen.parsedTable.warnings
                  }
                  computeError={uvvisWorkspace.activeSpecimen.computeError}
                  batchItems={uvvisWorkspace.visibleBatchItems}
                  batchSummary={uvvisWorkspace.batchSummary}
                />
              </div>
            </div>
          )
        ) : !activeSpecimen ? (
          <WelcomeLanding
            techniqueId="tensile"
            onFilesSelected={(files) => {
              void handleFilesAdded(files);
            }}
            onSelectSample={handleSelectSample}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
            {/* Sidebar esquerda: controle compacto */}
            <aside className="space-y-3">
              <SpecimensListPanel
                specimens={specimens}
                activeSpecimenId={activeSpecimen.id}
                onSelect={(id) => {
                  setBrushNotice(null);
                  workspace.setActiveSpecimenId(id);
                }}
                onAddFiles={(files) => {
                  void handleFilesAdded(files);
                }}
                onCycleColor={workspace.cycleSpecimenColor}
                onRename={workspace.renameSpecimen}
                onToggleVisible={workspace.toggleSpecimenVisibility}
                onToggleIncludeInStats={workspace.toggleSpecimenIncludeInStats}
                onRemove={workspace.removeSpecimen}
                onClearAll={handleRequestNewSession}
              />

              <SidebarSection
                title="Arquivo & Mapeamento"
                badge={`${activeSpecimen.parsedTable.rowCount}×${activeSpecimen.parsedTable.columns.length}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {activeSpecimen.parsedTable.fileName}
                      </div>
                      <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                        {activeSpecimen.parsedTable.encoding} ·{' '}
                        {(activeSpecimen.rawPreview.fileSizeBytes / 1024)
                          .toFixed(1)
                          .replace('.', ',')}{' '}
                        KB
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => filePickerRef.current?.click()}
                        title="Substituir o arquivo desta amostra"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        Trocar
                      </button>
                      <button
                        type="button"
                        onClick={handleRequestNewSession}
                        title="Voltar à tela inicial e exemplos"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <input
                        ref={filePickerRef}
                        type="file"
                        accept={SCIENTIFIC_FILE_ACCEPT}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void readScientificFile(file).then((result) => {
                              setBrushNotice(null);
                              workspace.replaceSpecimenFile(
                                activeSpecimen.id,
                                result.fileName,
                                result.text,
                                {
                                  detectedEncoding: result.detectedEncoding,
                                  fileSizeBytes: result.fileSizeBytes,
                                  warnings: result.warnings,
                                },
                              );
                            });
                          }
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>

                  <RawPreviewDrawer
                    preview={activeSpecimen.rawPreview}
                    overrides={activeSpecimen.parseOptions}
                    onChangeOverrides={(next) => {
                      setBrushNotice(null);
                      workspace.updateSpecimenParseOptions(
                        activeSpecimen.id,
                        next,
                      );
                    }}
                  />

                  <ColumnMappingPanel
                    columns={activeSpecimen.parsedTable.columns}
                    mapping={activeSpecimen.mapping}
                    onChangeMapping={(next) => {
                      setBrushNotice(null);
                      workspace.updateSpecimenMapping(activeSpecimen.id, next);
                    }}
                  />
                </div>
              </SidebarSection>

              <SidebarSection
                title="Geometria"
                badge={
                  activeSpecimen.mapping.inputMode === 'force-displacement'
                    ? 'L₀ / A₀'
                    : 'Opcional'
                }
                defaultOpen={
                  activeSpecimen.mapping.inputMode === 'force-displacement'
                }
              >
                <SpecimenGeometryPanel
                  mapping={activeSpecimen.mapping}
                  onChangeMapping={(next) => {
                    setBrushNotice(null);
                    workspace.updateSpecimenMapping(activeSpecimen.id, next);
                  }}
                  onApplyToAll={
                    specimens.length >= 2
                      ? () => workspace.applyGeometryToAll(activeSpecimen.id)
                      : undefined
                  }
                />
              </SidebarSection>

              <SidebarSection title="Tratamento & Ajuste">
                <TreatmentPanel
                  params={activeSpecimen.params}
                  strainUnit={displayOptions.strainUnit}
                  inputMode={activeSpecimen.mapping.inputMode}
                  displayElasticRangeMmMm={displayElasticRangeMmMm}
                  displayHollomonRangeMmMm={
                    activeSpecimen.params.hollomonRange ??
                    tensileResult?.hollomonFit?.trueStrainRange ??
                    null
                  }
                  onChangeParams={(next) => {
                    setBrushNotice(null);
                    workspace.updateSpecimenParams(activeSpecimen.id, next);
                  }}
                  onChangeDisplayElasticRange={handleChangeDisplayElasticRange}
                  onApplyToAll={
                    specimens.length >= 2
                      ? () => workspace.applyTreatmentToAll(activeSpecimen.id)
                      : undefined
                  }
                />
              </SidebarSection>
            </aside>

            {/* Bancada principal (direita) */}
            <div className="min-w-0 space-y-3.5">
              {/* 1. Faixa superior de KPIs da amostra ativa */}
              {tensileResult && (
                <ResultsSummary
                  result={tensileResult}
                  strainUnit={displayOptions.strainUnit}
                  yieldOffset={activeSpecimen.params.yieldOffset}
                  chordRange={activeSpecimen.params.chordRange}
                  secantStrain={activeSpecimen.params.secantStrain}
                  specimenName={activeSpecimen.name}
                  smoothingEnabled={activeSpecimen.params.smoothing.enabled}
                />
              )}

              {/* 2. Card do Gráfico Principal (folha branca preservada no dark mode) */}
              <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                <PlotToolbar
                  displayOptions={displayOptions}
                  hasRawBackgroundAvailable={hasRawBackgroundAvailable}
                  hasHollomonFit={Boolean(tensileResult?.hollomonFit)}
                  yieldMode={activeSpecimen.params.yieldMode ?? 'offset'}
                  hollomonUnavailableReason={
                    tensileResult && !tensileResult.hollomonStatus.applicable
                      ? tensileResult.hollomonStatus.reason
                      : null
                  }
                  publicationPlotConfig={finePublicationConfig}
                  onChangeDisplayOptions={setDisplayOptions}
                  onChangePublicationPlotConfig={setFinePublicationConfig}
                />

                <div className="p-3 sm:p-4">
                  {plotResult && visiblePlotSeries.length > 0 ? (
                    <>
                      <div className="overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
                        <TensilePlotSvg
                          ref={svgRef}
                          result={plotResult}
                          params={activeSpecimen.params}
                          displayOptions={displayOptions}
                          publicationPlotConfig={finePublicationConfig}
                          series={visiblePlotSeries}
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
                          Arraste horizontalmente sobre o gráfico para ajustar o trecho elástico da amostra ativa.
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/50 dark:text-slate-300">
                      {specimens.some((s) => s.result !== null)
                        ? 'Nenhuma curva visível no momento. Ative o ícone de olho em pelo menos uma amostra na barra lateral.'
                        : 'Não foi possível gerar o gráfico com os dados ou parâmetros atuais. Verifique os avisos na aba de Diagnóstico.'}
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
                      {
                        id: 'comparison',
                        label: `Comparativo & Estatística (${includedStatsCount})`,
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
                    <div className="space-y-4">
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

                      {tensileResult?.hollomonFit && (
                        <HollomonDiagnosticsSvg
                          hollomonFit={tensileResult.hollomonFit}
                          isDark={isDark}
                        />
                      )}
                    </div>
                  )}

                  {activeTab === 'comparison' && (
                    <ReplicatesStatsPanel
                      specimens={specimens}
                      activeSpecimenId={activeSpecimen.id}
                      onSelectSpecimen={(id) => {
                        setBrushNotice(null);
                        workspace.setActiveSpecimenId(id);
                      }}
                      onToggleIncludeInStats={
                        workspace.toggleSpecimenIncludeInStats
                      }
                    />
                  )}

                  {activeTab === 'export' &&
                    (tensileResult && exportMeta ? (
                      <ExportPanel
                        svgRef={svgRef}
                        result={tensileResult}
                        params={activeSpecimen.params}
                        meta={exportMeta}
                        batchSpecimens={batchSpecimens}
                        config={publicationConfig}
                        onChangeConfig={setPublicationConfig}
                      />
                    ) : (
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        Corrija os erros de entrada/parâmetros da amostra ativa para habilitar a exportação da figura e dos dados.
                      </p>
                    ))}

                  {activeTab === 'methodology' && (
                    <MethodologyPanel methodology={activeTechnique.methodology} />
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      <StandardsModal
        open={standardsModalOpen}
        onClose={() => setStandardsModalOpen(false)}
        techniqueName={activeTechnique.name}
        methodology={activeTechnique.methodology}
      />

      <ConfirmDialog
        open={confirmNewSessionOpen}
        title="Iniciar nova sessão?"
        message={`Você tem ${activeSessionCount} ${activeSessionCount === 1 ? 'amostra carregada' : 'amostras carregadas'}. Voltar à tela inicial vai limpar os dados e ajustes desta sessão.`}
        cancelLabel="Cancelar"
        confirmLabel="Limpar e voltar ao início"
        onCancel={() => setConfirmNewSessionOpen(false)}
        onConfirm={handleConfirmNewSession}
      />
    </div>
  );
}

export default App;
