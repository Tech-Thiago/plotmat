import {
  Activity,
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FolderOpen,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import {
  createNotebookEntry,
  extractElectrochemMetrics,
  extractElectromagMetrics,
  extractEprMetrics,
  extractFtirMetrics,
  extractLuminescenceMetrics,
  extractMechTestsMetrics,
  extractRamanMetrics,
  extractRheologyMetrics,
  extractTensileMetrics,
  extractThermalKineticsMetrics,
  extractThermalMetrics,
  extractTmaDtaMetrics,
  extractTribologyMetrics,
  extractUvVisMetrics,
  extractViscometryMetrics,
  extractXrdMetrics,
  extractXyFitMetrics,
  loadNotebookEntries,
  mergeNotebookEntries,
  saveNotebookEntries,
  type NotebookEntry,
  type SessionImportMode,
} from './core/session/sessionNotebook.ts';
import { SessionNotebookDrawer } from './components/session/SessionNotebookDrawer.tsx';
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
  luminescenceMethodology,
  type LuminescenceSamplePreset,
} from './modules/luminescence/index.ts';
import {
  getKineticsPresetsByMode,
  thermalMethodology,
  type KineticsSamplePreset,
  type ThermalSamplePreset,
} from './modules/thermal/index.ts';
import {
  tmadtaMethodology,
  type TmaDtaSamplePreset,
} from './modules/tmadta/index.ts';
import {
  rheologyMethodology,
  type RheologySamplePreset,
} from './modules/rheology/index.ts';
import {
  viscometryMethodology,
  type ViscometryComparisonEntry,
  type ViscometrySamplePreset,
} from './modules/viscometry/index.ts';
import {
  eprMethodology,
  type EprComparisonItem,
  type EprSamplePreset,
} from './modules/epr/index.ts';
import {
  tribologyMethodology,
  type TribologyComparisonEntry,
  type TribologySamplePreset,
} from './modules/tribology/index.ts';
import {
  xyfitMethodology,
  type XyFitComparisonEntry,
  type XyFitSamplePreset,
} from './modules/xyfit/index.ts';
import {
  mechtestsMethodology,
  type MechTestsComparisonEntry,
  type MechTestsSamplePreset,
} from './modules/mechtests/index.ts';
import {
  electromagMethodology,
  type ElectromagComparisonEntry,
  type ElectromagSamplePreset,
} from './modules/electromag/index.ts';
import {
  electrochemMethodology,
  type ElectrochemComparisonEntry,
  type ElectrochemSamplePreset,
} from './modules/electrochem/index.ts';
import { tensileModule } from './modules/tensile/index.ts';
import {
  uvvisMethodology,
  type UvVisSamplePreset,
} from './modules/uvvis/index.ts';
import {
  xrdMethodology,
  type XrdSamplePreset,
} from './modules/xrd/index.ts';
import { useTheme } from './hooks/useTheme.ts';
import { useFtirWorkspace } from './hooks/useFtirWorkspace.ts';
import { useLuminescenceWorkspace } from './hooks/useLuminescenceWorkspace.ts';
import { useRamanWorkspace } from './hooks/useRamanWorkspace.ts';
import { useThermalWorkspace } from './hooks/useThermalWorkspace.ts';
import { useThermalKineticsWorkspace } from './hooks/useThermalKineticsWorkspace.ts';
import { useTmaDtaWorkspace } from './hooks/useTmaDtaWorkspace.ts';
import { useRheologyWorkspace } from './hooks/useRheologyWorkspace.ts';
import { useViscometryWorkspace } from './hooks/useViscometryWorkspace.ts';
import { useEprWorkspace } from './hooks/useEprWorkspace.ts';
import { useTribologyWorkspace } from './hooks/useTribologyWorkspace.ts';
import { useXyFitWorkspace } from './hooks/useXyFitWorkspace.ts';
import { useMechTestsWorkspace } from './hooks/useMechTestsWorkspace.ts';
import { useElectromagWorkspace } from './hooks/useElectromagWorkspace.ts';
import { useElectrochemWorkspace } from './hooks/useElectrochemWorkspace.ts';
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
  DEFAULT_LUMINESCENCE_PLOT_OPTIONS,
  LuminescenceDataTable,
  LuminescenceExportPanel,
  LuminescenceParamsPanel,
  LuminescencePlotSvg,
  LuminescenceResultsCards,
  type LuminescencePlotDisplayOptions,
  type LuminescencePlotSeriesEntry,
} from './components/luminescence/index.ts';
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
  DEFAULT_KINETICS_PLOT_OPTIONS,
  KineticsDataTable,
  KineticsExportPanel,
  KineticsParamsPanel,
  KineticsPlotSvg,
  KineticsResultsCards,
  type KineticsPlotDisplayOptions,
} from './components/thermal/kinetics/index.ts';
import {
  DEFAULT_TMADTA_PLOT_OPTIONS,
  TmaDtaDataTable,
  TmaDtaExportPanel,
  TmaDtaParamsPanel,
  TmaDtaPlotSvg,
  TmaDtaResultsCards,
  type TmaDtaPlotDisplayOptions,
  type TmaDtaPlotSeriesEntry,
} from './components/tmadta/index.ts';
import {
  DEFAULT_RHEOLOGY_PLOT_OPTIONS,
  RheologyDataTable,
  RheologyExportPanel,
  RheologyParamsPanel,
  RheologyPlotSvg,
  RheologyResultsCards,
  type RheologyPlotDisplayOptions,
  type RheologyPlotSeriesEntry,
} from './components/rheology/index.ts';
import {
  DEFAULT_VISCOMETRY_PLOT_OPTIONS,
  ViscometryDataTable,
  ViscometryExportPanel,
  ViscometryParamsPanel,
  ViscometryPlotSvg,
  ViscometryResultsCards,
  type ViscometryPlotDisplayOptions,
  type ViscometryPlotSeriesEntry,
} from './components/viscometry/index.ts';
import {
  DEFAULT_EPR_PLOT_OPTIONS,
  EprDataTable,
  EprExportPanel,
  EprParamsPanel,
  EprPlotSvg,
  EprResultsCards,
  type EprPlotDisplayOptions,
  type EprPlotSeriesEntry,
} from './components/epr/index.ts';
import {
  DEFAULT_TRIBOLOGY_PLOT_OPTIONS,
  TribologyDataTable,
  TribologyExportPanel,
  TribologyParamsPanel,
  TribologyPlotSvg,
  TribologyResultsCards,
  type TribologyPlotDisplayOptions,
  type TribologyPlotSeriesEntry,
} from './components/tribology/index.ts';
import {
  DEFAULT_XYFIT_PLOT_OPTIONS,
  XyFitDataTable,
  XyFitExportPanel,
  XyFitParamsPanel,
  XyFitPlotSvg,
  XyFitResultsCards,
  type XyFitPlotDisplayOptions,
} from './components/xyfit/index.ts';
import {
  DEFAULT_MECHTESTS_PLOT_OPTIONS,
  MechTestsDataTable,
  MechTestsExportPanel,
  MechTestsParamsPanel,
  MechTestsPlotSvg,
  MechTestsResultsCards,
  type MechTestsPlotDisplayOptions,
} from './components/mechtests/index.ts';
import {
  DEFAULT_ELECTROMAG_PLOT_OPTIONS,
  ElectromagDataTable,
  ElectromagExportPanel,
  ElectromagParamsPanel,
  ElectromagPlotSvg,
  ElectromagResultsCards,
  type ElectromagPlotDisplayOptions,
} from './components/electromag/index.ts';
import {
  DEFAULT_ELECTROCHEM_PLOT_OPTIONS,
  ElectrochemDataTable,
  ElectrochemExportPanel,
  ElectrochemParamsPanel,
  ElectrochemPlotSvg,
  ElectrochemResultsCards,
  type ElectrochemPlotDisplayOptions,
} from './components/electrochem/index.ts';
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
import { UvVisExportPanel } from './components/uvvis/UvVisExportPanel.tsx';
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
import { AppSelect, ConfirmDialog, ErrorBoundary } from './components/ui/index.ts';
import { TechniqueTabsBar } from './components/ui/TechniqueTabsBar.tsx';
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
type LuminescenceBottomTabId = 'details' | 'export' | 'methodology';
type TmaDtaBottomTabId = 'details' | 'export' | 'methodology';
type RheologyBottomTabId = 'details' | 'export' | 'methodology';
type ViscometryBottomTabId = 'details' | 'export' | 'methodology';
type EprBottomTabId = 'details' | 'export' | 'methodology';
type TribologyBottomTabId = 'details' | 'export' | 'methodology';
type XyFitBottomTabId = 'details' | 'export' | 'methodology';
type MechTestsBottomTabId = 'details' | 'export' | 'methodology';
type ElectromagBottomTabId = 'details' | 'export' | 'methodology';
type ElectrochemBottomTabId = 'details' | 'export' | 'methodology';
type UvVisBottomTabId = 'details' | 'export' | 'methodology';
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

const DEFAULT_TENSILE_DISPLAY_OPTIONS: PlotDisplayOptions = {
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
};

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
  const uvvisSvgRef = useRef<SVGSVGElement>(null);
  const xrdSvgRef = useRef<SVGSVGElement>(null);
  const ftirSvgRef = useRef<SVGSVGElement>(null);
  const ramanSvgRef = useRef<SVGSVGElement>(null);
  const luminescenceSvgRef = useRef<SVGSVGElement>(null);
  const tmadtaSvgRef = useRef<SVGSVGElement>(null);
  const rheologySvgRef = useRef<SVGSVGElement>(null);
  const viscometrySvgRef = useRef<SVGSVGElement>(null);
  const eprSvgRef = useRef<SVGSVGElement>(null);
  const tribologySvgRef = useRef<SVGSVGElement>(null);
  const xyfitSvgRef = useRef<SVGSVGElement>(null);
  const mechtestsSvgRef = useRef<SVGSVGElement>(null);
  const electromagSvgRef = useRef<SVGSVGElement>(null);
  const electrochemSvgRef = useRef<SVGSVGElement>(null);
  const thermalSvgRef = useRef<SVGSVGElement>(null);
  const thermalKineticsSvgRef = useRef<SVGSVGElement>(null);
  const kineticsFileInputRef = useRef<HTMLInputElement>(null);
  const kineticsDragCounterRef = useRef(0);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const uvvisFilePickerRef = useRef<HTMLInputElement>(null);
  const xrdFilePickerRef = useRef<HTMLInputElement>(null);
  const ftirFilePickerRef = useRef<HTMLInputElement>(null);
  const ramanFilePickerRef = useRef<HTMLInputElement>(null);
  const luminescenceFilePickerRef = useRef<HTMLInputElement>(null);
  const tmadtaFilePickerRef = useRef<HTMLInputElement>(null);
  const rheologyFilePickerRef = useRef<HTMLInputElement>(null);
  const eprFilePickerRef = useRef<HTMLInputElement>(null);

  const workspace = useTensileWorkspace();
  const { specimens, activeSpecimen } = workspace;

  const uvvisWorkspace = useUvVisWorkspace();
  const [uvvisViewMode, setUvVisViewMode] =
    useState<UvVisPlotViewMode>('spectrum');
  const [uvvisPlotConfig, setUvVisPlotConfig] = useState<UvVisPlotConfig>(() => ({
    ...DEFAULT_UVVIS_PLOT_CONFIG,
    axisLimits: { ...DEFAULT_UVVIS_PLOT_CONFIG.axisLimits },
  }));
  const [uvvisActiveTab, setUvVisActiveTab] =
    useState<UvVisBottomTabId>('details');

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
  const [thermalSubWorkspace, setThermalSubWorkspace] = useState<
    'curves' | 'kinetics'
  >('curves');
  const [thermalPlotOptions, setThermalPlotOptions] =
    useState<ThermalPlotDisplayOptions>(() => ({
      ...DEFAULT_THERMAL_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_THERMAL_PLOT_OPTIONS.axisLimits },
    }));
  const [thermalActiveTab, setThermalActiveTab] =
    useState<ThermalBottomTabId>('events');

  const thermalKineticsWorkspace = useThermalKineticsWorkspace();
  const [kineticsPlotOptions, setKineticsPlotOptions] =
    useState<KineticsPlotDisplayOptions>(() => ({
      ...DEFAULT_KINETICS_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_KINETICS_PLOT_OPTIONS.axisLimits },
    }));
  const [kineticsActiveTab, setKineticsActiveTab] = useState<
    'details' | 'export' | 'methodology'
  >('details');
  const [kineticsIsDragging, setKineticsIsDragging] = useState(false);
  const [kineticsDropError, setKineticsDropError] = useState<string | null>(
    null,
  );

  const luminescenceWorkspace = useLuminescenceWorkspace();
  const [luminescencePlotOptions, setLuminescencePlotOptions] =
    useState<LuminescencePlotDisplayOptions>(() => ({
      ...DEFAULT_LUMINESCENCE_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_LUMINESCENCE_PLOT_OPTIONS.axisLimits },
    }));
  const [luminescenceActiveTab, setLuminescenceActiveTab] =
    useState<LuminescenceBottomTabId>('details');

  const tmadtaWorkspace = useTmaDtaWorkspace();
  const [tmadtaPlotOptions, setTmaDtaPlotOptions] =
    useState<TmaDtaPlotDisplayOptions>(() => ({
      ...DEFAULT_TMADTA_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_TMADTA_PLOT_OPTIONS.axisLimits },
    }));
  const [tmadtaActiveTab, setTmaDtaActiveTab] =
    useState<TmaDtaBottomTabId>('details');

  const rheologyWorkspace = useRheologyWorkspace();
  const [rheologyPlotOptions, setRheologyPlotOptions] =
    useState<RheologyPlotDisplayOptions>(() => ({
      ...DEFAULT_RHEOLOGY_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_RHEOLOGY_PLOT_OPTIONS.axisLimits },
    }));
  const [rheologyActiveTab, setRheologyActiveTab] =
    useState<RheologyBottomTabId>('details');

  const viscometryWorkspace = useViscometryWorkspace();
  const [viscometryPlotOptions, setViscometryPlotOptions] =
    useState<ViscometryPlotDisplayOptions>(() => ({
      ...DEFAULT_VISCOMETRY_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_VISCOMETRY_PLOT_OPTIONS.axisLimits },
    }));
  const [viscometryActiveTab, setViscometryActiveTab] =
    useState<ViscometryBottomTabId>('details');

  const eprWorkspace = useEprWorkspace();
  const [eprPlotOptions, setEprPlotOptions] =
    useState<EprPlotDisplayOptions>(() => ({
      ...DEFAULT_EPR_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_EPR_PLOT_OPTIONS.axisLimits },
    }));
  const [eprActiveTab, setEprActiveTab] = useState<EprBottomTabId>('details');

  const tribologyWorkspace = useTribologyWorkspace();
  const [tribologyPlotOptions, setTribologyPlotOptions] =
    useState<TribologyPlotDisplayOptions>(() => ({
      ...DEFAULT_TRIBOLOGY_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_TRIBOLOGY_PLOT_OPTIONS.axisLimits },
    }));
  const [tribologyActiveTab, setTribologyActiveTab] =
    useState<TribologyBottomTabId>('details');

  const xyfitWorkspace = useXyFitWorkspace();
  const [xyfitPlotOptions, setXyFitPlotOptions] =
    useState<XyFitPlotDisplayOptions>(() => ({
      ...DEFAULT_XYFIT_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_XYFIT_PLOT_OPTIONS.axisLimits },
    }));
  const [xyfitActiveTab, setXyFitActiveTab] =
    useState<XyFitBottomTabId>('details');
  const [xyfitDragDepth, setXyFitDragDepth] = useState(0);

  const mechtestsWorkspace = useMechTestsWorkspace();
  const [mechtestsPlotOptions, setMechTestsPlotOptions] =
    useState<MechTestsPlotDisplayOptions>(() => ({
      ...DEFAULT_MECHTESTS_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_MECHTESTS_PLOT_OPTIONS.axisLimits },
    }));
  const [mechtestsActiveTab, setMechTestsActiveTab] =
    useState<MechTestsBottomTabId>('details');
  const [mechtestsDragDepth, setMechTestsDragDepth] = useState(0);

  const electromagWorkspace = useElectromagWorkspace();
  const [electromagPlotOptions, setElectromagPlotOptions] =
    useState<ElectromagPlotDisplayOptions>(() => ({
      ...DEFAULT_ELECTROMAG_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_ELECTROMAG_PLOT_OPTIONS.axisLimits },
    }));
  const [electromagActiveTab, setElectromagActiveTab] =
    useState<ElectromagBottomTabId>('details');
  const [electromagDragDepth, setElectromagDragDepth] = useState(0);

  const electrochemWorkspace = useElectrochemWorkspace();
  const [electrochemPlotOptions, setElectrochemPlotOptions] =
    useState<ElectrochemPlotDisplayOptions>(() => ({
      ...DEFAULT_ELECTROCHEM_PLOT_OPTIONS,
      axisLimits: { ...DEFAULT_ELECTROCHEM_PLOT_OPTIONS.axisLimits },
    }));
  const [electrochemActiveTab, setElectrochemActiveTab] =
    useState<ElectrochemBottomTabId>('details');
  const [electrochemDragDepth, setElectrochemDragDepth] = useState(0);

  const isUvVis = selectedTechniqueId === 'uvvis';
  const isXrd = selectedTechniqueId === 'xrd';
  const isFtir = selectedTechniqueId === 'ftir';
  const isRaman = selectedTechniqueId === 'raman';
  const isThermal = selectedTechniqueId === 'thermal';
  const isLuminescence = selectedTechniqueId === 'luminescence';
  const isTmaDta = selectedTechniqueId === 'tmadta';
  const isRheology = selectedTechniqueId === 'rheology';
  const isViscometry = selectedTechniqueId === 'viscometry';
  const isEpr = selectedTechniqueId === 'epr';
  const isTribology = selectedTechniqueId === 'tribology';
  const isXyFit = selectedTechniqueId === 'xyfit';
  const isMechTests = selectedTechniqueId === 'mechtests';
  const isElectromag = selectedTechniqueId === 'electromag';
  const isElectrochem = selectedTechniqueId === 'electrochem';
  const activeSessionCount = isUvVis
    ? uvvisWorkspace.specimens.length
    : isXrd
      ? xrdWorkspace.specimens.length
      : isFtir
        ? ftirWorkspace.specimens.length
        : isRaman
          ? ramanWorkspace.specimens.length
          : isLuminescence
            ? luminescenceWorkspace.specimens.length
            : isTmaDta
              ? tmadtaWorkspace.specimens.length
              : isRheology
                ? rheologyWorkspace.specimens.length
                : isViscometry
                  ? viscometryWorkspace.samples.length
                  : isEpr
                    ? eprWorkspace.specimens.length
                    : isTribology
                      ? tribologyWorkspace.samples.length
                      : isXyFit
                        ? xyfitWorkspace.samples.length
                        : isMechTests
                          ? mechtestsWorkspace.samples.length
                          : isElectromag
                            ? electromagWorkspace.samples.length
                            : isElectrochem
                              ? electrochemWorkspace.samples.length
                              : isThermal
                          ? thermalWorkspace.specimens.length
                          : specimens.length;

  const [displayOptions, setDisplayOptions] = useState<PlotDisplayOptions>(() => ({
    ...DEFAULT_TENSILE_DISPLAY_OPTIONS,
  }));
  const [publicationConfig, setPublicationConfig] =
    useState<ExportFigureConfig>(DEFAULT_PUBLICATION_CONFIG);
  const [finePublicationConfig, setFinePublicationConfig] =
    useState<PublicationPlotConfig>(DEFAULT_PUBLICATION_PLOT_CONFIG);
  const [brushNotice, setBrushNotice] = useState<AnalysisWarning | null>(null);
  const [activeTab, setActiveTab] = useState<BottomTabId>('diagnostics');
  const [confirmNewSessionOpen, setConfirmNewSessionOpen] = useState(false);

  const [notebookEntries, setNotebookEntries] = useState<NotebookEntry[]>(() =>
    loadNotebookEntries(),
  );
  const [notebookStorageError, setNotebookStorageError] = useState<string | null>(
    null,
  );
  const [notebookDrawerOpen, setNotebookDrawerOpen] = useState(false);
  const [justRecorded, setJustRecorded] = useState(false);

  useEffect(() => {
    const res = saveNotebookEntries(notebookEntries);
    setNotebookStorageError(res.ok ? null : (res.error ?? 'Erro ao persistir caderno.'));
  }, [notebookEntries]);

  const activeNotebookSnapshot = useMemo(() => {
    let sampleName = '';
    let summaryMetrics: Record<string, string> = {};

    if (isUvVis && uvvisWorkspace.activeSpecimen?.result) {
      sampleName = uvvisWorkspace.activeSpecimen.name;
      summaryMetrics = extractUvVisMetrics(uvvisWorkspace.activeSpecimen.result);
    } else if (isXrd && xrdWorkspace.activeSpecimen?.result) {
      sampleName = xrdWorkspace.activeSpecimen.name;
      summaryMetrics = extractXrdMetrics(xrdWorkspace.activeSpecimen.result);
    } else if (isFtir && ftirWorkspace.activeSpecimen?.result) {
      sampleName = ftirWorkspace.activeSpecimen.name;
      summaryMetrics = extractFtirMetrics(ftirWorkspace.activeSpecimen.result);
    } else if (isRaman && ramanWorkspace.activeSpecimen?.result) {
      sampleName = ramanWorkspace.activeSpecimen.name;
      summaryMetrics = extractRamanMetrics(ramanWorkspace.activeSpecimen.result);
    } else if (isLuminescence && luminescenceWorkspace.activeSpecimen?.result) {
      sampleName = luminescenceWorkspace.activeSpecimen.name;
      summaryMetrics = extractLuminescenceMetrics(
        luminescenceWorkspace.activeSpecimen.result,
      );
    } else if (isThermal) {
      if (thermalSubWorkspace === 'kinetics' && thermalKineticsWorkspace.result) {
        sampleName = thermalKineticsWorkspace.activeSampleName || 'Cinética Térmica';
        summaryMetrics = extractThermalKineticsMetrics(thermalKineticsWorkspace.result);
      } else if (thermalWorkspace.activeSpecimen?.result) {
        sampleName = thermalWorkspace.activeSpecimen.name;
        summaryMetrics = extractThermalMetrics(thermalWorkspace.activeSpecimen.result);
      }
    } else if (isTmaDta && tmadtaWorkspace.activeSpecimen?.result) {
      sampleName = tmadtaWorkspace.activeSpecimen.name;
      summaryMetrics = extractTmaDtaMetrics(tmadtaWorkspace.activeSpecimen.result);
    } else if (isRheology && rheologyWorkspace.activeSpecimen?.result) {
      sampleName = rheologyWorkspace.activeSpecimen.name;
      summaryMetrics = extractRheologyMetrics(rheologyWorkspace.activeSpecimen.result);
    } else if (isViscometry && viscometryWorkspace.activeSample?.result) {
      sampleName = viscometryWorkspace.activeSample.name;
      summaryMetrics = extractViscometryMetrics(viscometryWorkspace.activeSample.result);
    } else if (isEpr && eprWorkspace.activeSpecimen?.result) {
      sampleName = eprWorkspace.activeSpecimen.name;
      summaryMetrics = extractEprMetrics(eprWorkspace.activeSpecimen.result);
    } else if (isTribology && tribologyWorkspace.activeSample?.result) {
      sampleName = tribologyWorkspace.activeSample.name;
      summaryMetrics = extractTribologyMetrics(tribologyWorkspace.activeSample.result);
    } else if (isXyFit && xyfitWorkspace.activeSample?.result) {
      sampleName = xyfitWorkspace.activeSample.name;
      summaryMetrics = extractXyFitMetrics(xyfitWorkspace.activeSample.result);
    } else if (isMechTests && mechtestsWorkspace.activeSample?.result) {
      sampleName = mechtestsWorkspace.activeSample.name;
      summaryMetrics = extractMechTestsMetrics(mechtestsWorkspace.activeSample.result);
    } else if (isElectromag && electromagWorkspace.activeSample?.result) {
      sampleName = electromagWorkspace.activeSample.name;
      summaryMetrics = extractElectromagMetrics(electromagWorkspace.activeSample.result);
    } else if (isElectrochem && electrochemWorkspace.activeSample?.result) {
      sampleName = electrochemWorkspace.activeSample.name;
      summaryMetrics = extractElectrochemMetrics(electrochemWorkspace.activeSample.result);
    } else if (!isUvVis && !isXrd && !isFtir && !isRaman && !isLuminescence && !isThermal && !isTmaDta && !isRheology && !isViscometry && !isEpr && !isTribology && !isXyFit && !isMechTests && !isElectromag && !isElectrochem && activeSpecimen?.result) {
      sampleName = activeSpecimen.name;
      summaryMetrics = extractTensileMetrics(activeSpecimen.result);
    }

    if (Object.keys(summaryMetrics).length === 0) return null;

    return {
      sampleName: sampleName || activeTechnique.name,
      techniqueId: activeTechnique.id,
      techniqueLabel: activeTechnique.name,
      summaryMetrics,
    };
  }, [
    isUvVis,
    isXrd,
    isFtir,
    isRaman,
    isLuminescence,
    isThermal,
    thermalSubWorkspace,
    isTmaDta,
    isRheology,
    isViscometry,
    isEpr,
    isTribology,
    isXyFit,
    isMechTests,
    isElectromag,
    isElectrochem,
    uvvisWorkspace.activeSpecimen,
    xrdWorkspace.activeSpecimen,
    ftirWorkspace.activeSpecimen,
    ramanWorkspace.activeSpecimen,
    luminescenceWorkspace.activeSpecimen,
    thermalWorkspace.activeSpecimen,
    thermalKineticsWorkspace.result,
    thermalKineticsWorkspace.activeSampleName,
    tmadtaWorkspace.activeSpecimen,
    rheologyWorkspace.activeSpecimen,
    viscometryWorkspace.activeSample,
    eprWorkspace.activeSpecimen,
    tribologyWorkspace.activeSample,
    xyfitWorkspace.activeSample,
    mechtestsWorkspace.activeSample,
    electromagWorkspace.activeSample,
    electrochemWorkspace.activeSample,
    activeSpecimen,
    activeTechnique,
  ]);

  const handleRecordCurrentResult = () => {
    if (!activeNotebookSnapshot) return;
    const entry = createNotebookEntry(activeNotebookSnapshot);
    setNotebookEntries((prev) => [entry, ...prev]);
    setJustRecorded(true);
    window.setTimeout(() => setJustRecorded(false), 1800);
  };

  const handleUpdateNotebookEntry = (
    id: string,
    patch: { sampleName?: string; notes?: string },
  ) => {
    setNotebookEntries((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  };

  const handleRemoveNotebookEntry = (id: string) => {
    setNotebookEntries((prev) => prev.filter((entry) => entry.id !== id));
  };

  const handleClearNotebook = () => {
    setNotebookEntries([]);
  };

  const handleImportNotebookEntries = (
    incoming: readonly NotebookEntry[],
    mode: SessionImportMode,
  ) => {
    setNotebookEntries((prev) => mergeNotebookEntries(prev, incoming, mode));
  };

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
      setUvVisActiveTab('details');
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

    if (isLuminescence) {
      luminescenceWorkspace.clearAllSpecimens();
      setLuminescencePlotOptions({
        ...DEFAULT_LUMINESCENCE_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_LUMINESCENCE_PLOT_OPTIONS.axisLimits },
      });
      setLuminescenceActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isTmaDta) {
      tmadtaWorkspace.clearAllSpecimens();
      setTmaDtaPlotOptions({
        ...DEFAULT_TMADTA_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_TMADTA_PLOT_OPTIONS.axisLimits },
      });
      setTmaDtaActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isRheology) {
      rheologyWorkspace.clearAllSpecimens();
      setRheologyPlotOptions({
        ...DEFAULT_RHEOLOGY_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_RHEOLOGY_PLOT_OPTIONS.axisLimits },
      });
      setRheologyActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isViscometry) {
      viscometryWorkspace.clearAllSamples();
      setViscometryPlotOptions({
        ...DEFAULT_VISCOMETRY_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_VISCOMETRY_PLOT_OPTIONS.axisLimits },
      });
      setViscometryActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isEpr) {
      eprWorkspace.clearAllSpecimens();
      setEprPlotOptions({
        ...DEFAULT_EPR_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_EPR_PLOT_OPTIONS.axisLimits },
      });
      setEprActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isTribology) {
      tribologyWorkspace.clearAllSamples();
      setTribologyPlotOptions({
        ...DEFAULT_TRIBOLOGY_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_TRIBOLOGY_PLOT_OPTIONS.axisLimits },
      });
      setTribologyActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isXyFit) {
      xyfitWorkspace.clearAllSamples();
      setXyFitPlotOptions({
        ...DEFAULT_XYFIT_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_XYFIT_PLOT_OPTIONS.axisLimits },
      });
      setXyFitActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isMechTests) {
      mechtestsWorkspace.clearAllSamples();
      setMechTestsPlotOptions({
        ...DEFAULT_MECHTESTS_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_MECHTESTS_PLOT_OPTIONS.axisLimits },
      });
      setMechTestsActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isElectromag) {
      electromagWorkspace.clearAllSamples();
      setElectromagPlotOptions({
        ...DEFAULT_ELECTROMAG_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_ELECTROMAG_PLOT_OPTIONS.axisLimits },
      });
      setElectromagActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    if (isElectrochem) {
      electrochemWorkspace.clearAllSamples();
      setElectrochemPlotOptions({
        ...DEFAULT_ELECTROCHEM_PLOT_OPTIONS,
        axisLimits: { ...DEFAULT_ELECTROCHEM_PLOT_OPTIONS.axisLimits },
      });
      setElectrochemActiveTab('details');
      setConfirmNewSessionOpen(false);
      return;
    }

    workspace.clearAllSpecimens();
    setDisplayOptions({ ...DEFAULT_TENSILE_DISPLAY_OPTIONS });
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
    setThermalSubWorkspace('curves');
    setThermalPlotOptions((prev) => ({
      ...prev,
      multiSampleMode: 'overlay',
      title: created.name,
      axisLimits: { ...DEFAULT_THERMAL_PLOT_OPTIONS.axisLimits },
    }));
    setThermalActiveTab('events');
  };

  const handleSelectThermalKineticsSample = (preset: KineticsSamplePreset) => {
    setKineticsDropError(null);
    thermalKineticsWorkspace.loadPreset(preset);
    setThermalSubWorkspace('kinetics');
    setKineticsPlotOptions({
      ...DEFAULT_KINETICS_PLOT_OPTIONS,
      title: preset.name,
      axisLimits: { ...DEFAULT_KINETICS_PLOT_OPTIONS.axisLimits },
    });
    setKineticsActiveTab('details');
  };

  const handleKineticsFilesImport = async (files: File[]) => {
    if (files.length === 0) return;
    setKineticsDropError(null);
    try {
      if (thermalKineticsWorkspace.mode === 'kissinger') {
        await thermalKineticsWorkspace.importKissingerFile(files[0]);
      } else if (thermalKineticsWorkspace.mode === 'isoconversional') {
        await thermalKineticsWorkspace.addIsoFiles(files);
      } else {
        await thermalKineticsWorkspace.importAvramiFile(files[0]);
      }
    } catch (err) {
      setKineticsDropError(
        err instanceof Error
          ? err.message
          : 'Erro ao importar arquivo(s) para Cinética Térmica.',
      );
    }
  };

  const handleKineticsDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    kineticsDragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setKineticsIsDragging(true);
    }
  };

  const handleKineticsDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleKineticsDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    kineticsDragCounterRef.current = Math.max(
      0,
      kineticsDragCounterRef.current - 1,
    );
    if (kineticsDragCounterRef.current === 0) {
      setKineticsIsDragging(false);
    }
  };

  const handleKineticsDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    kineticsDragCounterRef.current = 0;
    setKineticsIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) {
      void handleKineticsFilesImport(dropped);
    }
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

  const handleLuminescenceFilesAdded = async (files: File[]) => {
    const wasEmpty = luminescenceWorkspace.specimens.length === 0;
    const added = await luminescenceWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setLuminescencePlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1 ? 'Espectroscopia de Luminescência — Comparativo' : first.name,
        axisLimits: { ...DEFAULT_LUMINESCENCE_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectLuminescenceSample = (preset: LuminescenceSamplePreset) => {
    const created = luminescenceWorkspace.loadSamplePreset(preset);
    setLuminescencePlotOptions((prev) => ({
      ...prev,
      title: created.name,
      lifetimeLogY: created.params.logScaleY,
      quenchingView: 'stern_volmer',
      axisLimits: { ...DEFAULT_LUMINESCENCE_PLOT_OPTIONS.axisLimits },
    }));
    setLuminescenceActiveTab('details');
  };

  const luminescencePlotSeries: LuminescencePlotSeriesEntry[] = useMemo(
    () =>
      luminescenceWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === luminescenceWorkspace.activeSpecimen?.id,
        })),
    [luminescenceWorkspace.specimens, luminescenceWorkspace.activeSpecimen?.id],
  );

  const combinedLuminescenceWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = luminescenceWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) list.push(...sp.result.warnings);
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [luminescenceWorkspace.activeSpecimen]);

  const handleTmaDtaFilesAdded = async (files: File[]) => {
    const wasEmpty = tmadtaWorkspace.specimens.length === 0;
    const added = await tmadtaWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setTmaDtaPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? `${first.params.mode.toUpperCase()} — Comparativo`
            : first.name,
        showDiffCteSubplot: first.params.showDiffCte,
        axisLimits: { ...DEFAULT_TMADTA_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectTmaDtaSample = (preset: TmaDtaSamplePreset) => {
    const created = tmadtaWorkspace.loadSamplePreset(preset);
    setTmaDtaPlotOptions((prev) => ({
      ...prev,
      title: created.name,
      showDiffCteSubplot: created.params.showDiffCte,
      axisLimits: { ...DEFAULT_TMADTA_PLOT_OPTIONS.axisLimits },
    }));
    setTmaDtaActiveTab('details');
  };

  const tmadtaPlotSeries: TmaDtaPlotSeriesEntry[] = useMemo(
    () =>
      tmadtaWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === tmadtaWorkspace.activeSpecimen?.id,
        })),
    [tmadtaWorkspace.specimens, tmadtaWorkspace.activeSpecimen?.id],
  );

  const combinedTmaDtaWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = tmadtaWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) list.push(...sp.result.warnings);
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [tmadtaWorkspace.activeSpecimen]);

  const handleRheologyFilesAdded = async (files: File[]) => {
    const wasEmpty = rheologyWorkspace.specimens.length === 0;
    const added = await rheologyWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setRheologyPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? 'Reologia — Comparativo'
            : first.name,
        axisLimits: { ...DEFAULT_RHEOLOGY_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectRheologySample = (preset: RheologySamplePreset) => {
    const created = rheologyWorkspace.loadSamplePreset(preset);
    setRheologyPlotOptions((prev) => ({
      ...prev,
      title: created.name,
      logX: true,
      logY: true,
      oscSecondaryOverlay: 'none',
      axisLimits: { ...DEFAULT_RHEOLOGY_PLOT_OPTIONS.axisLimits },
    }));
    setRheologyActiveTab('details');
  };

  const rheologyPlotSeries: RheologyPlotSeriesEntry[] = useMemo(
    () =>
      rheologyWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === rheologyWorkspace.activeSpecimen?.id,
        })),
    [rheologyWorkspace.specimens, rheologyWorkspace.activeSpecimen?.id],
  );

  const handleViscometryFilesAdded = async (files: File[]) => {
    const wasEmpty = viscometryWorkspace.samples.length === 0;
    const added = await viscometryWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setViscometryPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? 'Viscosimetria — Comparativo de Ensaios'
            : first.name,
        axisLimits: { ...DEFAULT_VISCOMETRY_PLOT_OPTIONS.axisLimits },
      }));
      setViscometryActiveTab('details');
    }
  };

  const handleSelectViscometrySample = (preset: ViscometrySamplePreset) => {
    const created = viscometryWorkspace.loadSamplePreset(preset);
    setViscometryPlotOptions((prev) => ({
      ...prev,
      subMode: 'eta_vs_T',
      title:
        created.length > 1
          ? 'Viscosimetria — Lote Multi-Ensaio'
          : (created[0]?.name ?? preset.name),
      axisLimits: { ...DEFAULT_VISCOMETRY_PLOT_OPTIONS.axisLimits },
    }));
    setViscometryActiveTab('details');
  };

  const viscometryPlotSeries: ViscometryPlotSeriesEntry[] = useMemo(
    () =>
      viscometryWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === viscometryWorkspace.activeSample?.id,
        })),
    [viscometryWorkspace.samples, viscometryWorkspace.activeSample?.id],
  );

  const viscometryComparisonEntries: ViscometryComparisonEntry[] = useMemo(
    () =>
      viscometryWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          sampleName: s.name,
          result: s.result!,
        })),
    [viscometryWorkspace.samples],
  );

  const handleTribologyFilesAdded = async (files: File[]) => {
    const wasEmpty = tribologyWorkspace.samples.length === 0;
    const added = await tribologyWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setTribologyPlotOptions((prev) => ({
        ...prev,
        title:
          added.length > 1
            ? 'Tribologia & Usinagem — Comparativo'
            : first.name,
        axisLimits: { ...DEFAULT_TRIBOLOGY_PLOT_OPTIONS.axisLimits },
      }));
      setTribologyActiveTab('details');
    }
  };

  const handleSelectTribologySample = (preset: TribologySamplePreset) => {
    const created = tribologyWorkspace.loadSamplePreset(preset);
    setTribologyPlotOptions((prev) => ({
      ...prev,
      taylorScale: 'log_log',
      title: created[0]?.name ?? preset.name,
      axisLimits: { ...DEFAULT_TRIBOLOGY_PLOT_OPTIONS.axisLimits },
    }));
    setTribologyActiveTab('details');
  };

  const tribologyPlotSeries: TribologyPlotSeriesEntry[] = useMemo(
    () =>
      tribologyWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === tribologyWorkspace.activeSample?.id,
        })),
    [tribologyWorkspace.samples, tribologyWorkspace.activeSample?.id],
  );

  const tribologyComparisonEntries: TribologyComparisonEntry[] = useMemo(
    () =>
      tribologyWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          sampleName: s.name,
          result: s.result!,
        })),
    [tribologyWorkspace.samples],
  );

  const handleXyFitFilesAdded = async (files: File[]) => {
    const wasEmpty = xyfitWorkspace.samples.length === 0;
    const added = await xyfitWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setXyFitPlotOptions((prev) => ({
        ...prev,
        title: first.name,
        axisLimits: { ...DEFAULT_XYFIT_PLOT_OPTIONS.axisLimits },
      }));
      setXyFitActiveTab('details');
    }
  };

  const handleSelectXyFitSample = (preset: XyFitSamplePreset) => {
    const created = xyfitWorkspace.loadSamplePreset(preset);
    setXyFitPlotOptions((prev) => ({
      ...prev,
      title: created[0]?.name ?? preset.name,
      axisLimits: { ...DEFAULT_XYFIT_PLOT_OPTIONS.axisLimits },
    }));
    setXyFitActiveTab('details');
  };

  const xyfitComparisonEntries: XyFitComparisonEntry[] = useMemo(
    () =>
      xyfitWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          sampleName: s.name,
          result: s.result!,
        })),
    [xyfitWorkspace.samples],
  );

  const handleXyFitDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setXyFitDragDepth((d) => d + 1);
  };

  const handleXyFitDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleXyFitDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setXyFitDragDepth((d) => Math.max(0, d - 1));
  };

  const handleXyFitDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setXyFitDragDepth(0);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void handleXyFitFilesAdded(files);
    }
  };

  const handleMechTestsFilesAdded = async (files: File[]) => {
    const wasEmpty = mechtestsWorkspace.samples.length === 0;
    const added = await mechtestsWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setMechTestsPlotOptions((prev) => ({
        ...prev,
        title: first.name,
        axisLimits: { ...DEFAULT_MECHTESTS_PLOT_OPTIONS.axisLimits },
      }));
      setMechTestsActiveTab('details');
    }
  };

  const handleSelectMechTestsSample = (preset: MechTestsSamplePreset) => {
    const created = mechtestsWorkspace.loadSamplePreset(preset);
    setMechTestsPlotOptions((prev) => ({
      ...prev,
      title: created[0]?.name ?? preset.name,
      axisLimits: { ...DEFAULT_MECHTESTS_PLOT_OPTIONS.axisLimits },
    }));
    setMechTestsActiveTab('details');
  };

  const mechtestsComparisonEntries: MechTestsComparisonEntry[] = useMemo(
    () =>
      mechtestsWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          sampleName: s.name,
          result: s.result!,
        })),
    [mechtestsWorkspace.samples],
  );

  const handleMechTestsDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMechTestsDragDepth((d) => d + 1);
  };

  const handleMechTestsDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleMechTestsDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMechTestsDragDepth((d) => Math.max(0, d - 1));
  };

  const handleMechTestsDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMechTestsDragDepth(0);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void handleMechTestsFilesAdded(files);
    }
  };

  const handleElectromagFilesAdded = async (files: File[]) => {
    const wasEmpty = electromagWorkspace.samples.length === 0;
    const added = await electromagWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setElectromagPlotOptions((prev) => ({
        ...prev,
        title: first.name,
        axisLimits: { ...DEFAULT_ELECTROMAG_PLOT_OPTIONS.axisLimits },
      }));
      setElectromagActiveTab('details');
    }
  };

  const handleSelectElectromagSample = (preset: ElectromagSamplePreset) => {
    const created = electromagWorkspace.loadSamplePreset(preset);
    setElectromagPlotOptions((prev) => ({
      ...prev,
      title: created[0]?.name ?? preset.name,
      varistorScale: 'loglog',
      axisLimits: { ...DEFAULT_ELECTROMAG_PLOT_OPTIONS.axisLimits },
    }));
    setElectromagActiveTab('details');
  };

  const electromagComparisonEntries: ElectromagComparisonEntry[] = useMemo(
    () =>
      electromagWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          sampleName: s.name,
          result: s.result!,
        })),
    [electromagWorkspace.samples],
  );

  const handleElectromagDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setElectromagDragDepth((d) => d + 1);
  };

  const handleElectromagDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleElectromagDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setElectromagDragDepth((d) => Math.max(0, d - 1));
  };

  const handleElectromagDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setElectromagDragDepth(0);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void handleElectromagFilesAdded(files);
    }
  };

  const handleElectrochemFilesAdded = async (files: File[]) => {
    const wasEmpty = electrochemWorkspace.samples.length === 0;
    const added = await electrochemWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setElectrochemPlotOptions((prev) => ({
        ...prev,
        title: first.name,
        axisLimits: { ...DEFAULT_ELECTROCHEM_PLOT_OPTIONS.axisLimits },
      }));
      setElectrochemActiveTab('details');
    }
  };

  const handleSelectElectrochemSample = (preset: ElectrochemSamplePreset) => {
    const created = electrochemWorkspace.loadSamplePreset(preset);
    setElectrochemPlotOptions((prev) => ({
      ...prev,
      title: created[0]?.name ?? preset.name,
      eisView: 'nyquist',
      axisLimits: { ...DEFAULT_ELECTROCHEM_PLOT_OPTIONS.axisLimits },
    }));
    setElectrochemActiveTab('details');
  };

  const electrochemComparisonEntries: ElectrochemComparisonEntry[] = useMemo(
    () =>
      electrochemWorkspace.samples
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          sampleName: s.name,
          result: s.result!,
        })),
    [electrochemWorkspace.samples],
  );

  const handleElectrochemDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setElectrochemDragDepth((d) => d + 1);
  };

  const handleElectrochemDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleElectrochemDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setElectrochemDragDepth((d) => Math.max(0, d - 1));
  };

  const handleElectrochemDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setElectrochemDragDepth(0);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void handleElectrochemFilesAdded(files);
    }
  };

  const combinedRheologyWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = rheologyWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) list.push(...sp.result.warnings);
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [rheologyWorkspace.activeSpecimen]);

  const handleEprFilesAdded = async (files: File[]) => {
    const wasEmpty = eprWorkspace.specimens.length === 0;
    const added = await eprWorkspace.addFiles(files);
    if (added.length === 0) return;
    if (wasEmpty) {
      const first = added[0];
      setEprPlotOptions((prev) => ({
        ...prev,
        title: added.length > 1 ? 'CW-EPR — Comparativo' : first.name,
        axisLimits: { ...DEFAULT_EPR_PLOT_OPTIONS.axisLimits },
      }));
    }
  };

  const handleSelectEprSample = (preset: EprSamplePreset) => {
    const created = eprWorkspace.loadSamplePreset(preset);
    setEprPlotOptions((prev) => ({
      ...prev,
      title: created.name,
      viewMode: 'derivative',
      xAxisMode: 'field_mT',
      axisLimits: { ...DEFAULT_EPR_PLOT_OPTIONS.axisLimits },
    }));
    setEprActiveTab('details');
  };

  const eprPlotSeries: EprPlotSeriesEntry[] = useMemo(
    () =>
      eprWorkspace.specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
          isActive: s.id === eprWorkspace.activeSpecimen?.id,
        })),
    [eprWorkspace.specimens, eprWorkspace.activeSpecimen?.id],
  );

  const eprComparisonItems: EprComparisonItem[] = useMemo(
    () =>
      eprWorkspace.specimens
        .filter((s) => s.visible && s.includeInStats && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
        })),
    [eprWorkspace.specimens],
  );

  const combinedEprWarnings = useMemo<AnalysisWarning[]>(() => {
    const sp = eprWorkspace.activeSpecimen;
    if (!sp) return [];
    const list: AnalysisWarning[] = [...sp.parsedTable.warnings];
    if (sp.result) list.push(...sp.result.warnings);
    if (sp.computeError) {
      list.push({
        level: 'error',
        code: 'COMPUTATION_ERROR',
        message: sp.computeError,
      });
    }
    return list;
  }, [eprWorkspace.activeSpecimen]);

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
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#111827]/95">
        <div className="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-3 px-4">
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
            {activeNotebookSnapshot && (
              <button
                type="button"
                onClick={handleRecordCurrentResult}
                aria-label="Registrar no resumo"
                title="Registrar métricas atuais da amostra no Caderno de Resumo"
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-sm leading-snug font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
              >
                {justRecorded ? (
                  <Check className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                ) : (
                  <BookmarkPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {justRecorded ? 'Registrado' : 'Registrar no resumo'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setNotebookDrawerOpen(true)}
              aria-label={`Caderno de Resumo (${notebookEntries.length})`}
              title="Abrir Caderno de Resumo da Sessão"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm leading-snug font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:border-sky-500/40 dark:hover:bg-slate-800 dark:hover:text-sky-300"
            >
              <ClipboardList className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              <span className="hidden sm:inline">Caderno</span>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {notebookEntries.length}
              </span>
            </button>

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

        <TechniqueTabsBar
          techniques={techniques}
          selectedTechniqueId={selectedTechniqueId}
          onSelectTechnique={setSelectedTechniqueId}
        />
      </header>

      {/* Conteúdo principal */}
      <main key={selectedTechniqueId} className="mx-auto max-w-[1440px] px-4 pt-4 pb-6">
        <ErrorBoundary key={selectedTechniqueId} scopeLabel={activeTechnique.name}>
        {isEpr ? (
          !eprWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="epr"
              onFilesSelected={(files) => {
                void handleEprFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectEprSample={handleSelectEprSample}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={eprWorkspace.specimens}
                  activeSpecimenId={eprWorkspace.activeSpecimen.id}
                  onSelect={(id) => eprWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleEprFilesAdded(files);
                  }}
                  onCycleColor={eprWorkspace.cycleSpecimenColor}
                  onRename={eprWorkspace.renameSpecimen}
                  onToggleVisible={eprWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={eprWorkspace.toggleSpecimenIncludeInStats}
                  onRemove={eprWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Mapeamento"
                  badge={`${eprWorkspace.activeSpecimen.parsedTable.rowCount}×${eprWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {eprWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {eprWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(eprWorkspace.activeSpecimen.rawPreview.fileSizeBytes / 1024)
                            .toFixed(1)
                            .replace('.', ',')}{' '}
                          KB
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => eprFilePickerRef.current?.click()}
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
                          ref={eprFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && eprWorkspace.activeSpecimen) {
                              const targetId = eprWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                eprWorkspace.replaceSpecimenFile(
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
                      preview={eprWorkspace.activeSpecimen.rawPreview}
                      overrides={eprWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        eprWorkspace.updateSpecimenParseOptions(
                          eprWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />

                    {eprWorkspace.activeSpecimen.parsedTable.columns.length > 0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo X (Campo B)
                          </span>
                          <AppSelect
                            value={eprWorkspace.activeSpecimen.xColIndex}
                            onChange={(e) =>
                              eprWorkspace.updateSpecimenColumns(
                                eprWorkspace.activeSpecimen!.id,
                                Number(e.target.value),
                                eprWorkspace.activeSpecimen!.yColIndex,
                              )
                            }
                            className="w-full text-xs"
                          >
                            {eprWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </AppSelect>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (Sinal EPR)
                          </span>
                          <AppSelect
                            value={eprWorkspace.activeSpecimen.yColIndex}
                            onChange={(e) =>
                              eprWorkspace.updateSpecimenColumns(
                                eprWorkspace.activeSpecimen!.id,
                                eprWorkspace.activeSpecimen!.xColIndex,
                                Number(e.target.value),
                              )
                            }
                            className="w-full text-xs"
                          >
                            {eprWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </AppSelect>
                        </label>
                      </div>
                    )}
                  </div>
                </SidebarSection>

                <EprParamsPanel
                  params={eprWorkspace.activeSpecimen.params}
                  onChange={(nextParams) =>
                    eprWorkspace.updateSpecimenParams(
                      eprWorkspace.activeSpecimen!.id,
                      nextParams,
                    )
                  }
                  onApplyToAll={
                    eprWorkspace.specimens.length >= 2
                      ? () =>
                          eprWorkspace.applyParamsToAll(
                            eprWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {eprWorkspace.activeSpecimen.result && (
                  <EprResultsCards
                    sampleName={eprWorkspace.activeSpecimen.name}
                    result={eprWorkspace.activeSpecimen.result}
                  />
                )}

                <EprPlotSvg
                  ref={eprSvgRef}
                  series={eprPlotSeries}
                  options={eprPlotOptions}
                  onChangeOptions={setEprPlotOptions}
                  activeSampleName={eprWorkspace.activeSpecimen.name}
                />

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de CW-EPR"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = eprActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setEprActiveTab(tab.id)}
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
                    {eprActiveTab === 'details' && (
                      <div className="space-y-4">
                        {eprWorkspace.activeSpecimen.result && (
                          <EprDataTable
                            sampleName={eprWorkspace.activeSpecimen.name}
                            result={eprWorkspace.activeSpecimen.result}
                            comparisonItems={eprComparisonItems}
                          />
                        )}
                        <WarningsPanel warnings={combinedEprWarnings} />
                      </div>
                    )}

                    {eprActiveTab === 'export' &&
                      (eprWorkspace.activeSpecimen.result ? (
                        <EprExportPanel
                          svgRef={eprSvgRef}
                          sampleName={eprWorkspace.activeSpecimen.name}
                          result={eprWorkspace.activeSpecimen.result}
                          comparisonItems={eprComparisonItems}
                          title={eprPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setEprPlotOptions((prev) => ({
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

                    {eprActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={eprMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isRheology ? (
          !rheologyWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="rheology"
              onFilesSelected={(files) => {
                void handleRheologyFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectRheologySample={handleSelectRheologySample}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={rheologyWorkspace.specimens}
                  activeSpecimenId={rheologyWorkspace.activeSpecimen.id}
                  onSelect={(id) => rheologyWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleRheologyFilesAdded(files);
                  }}
                  onCycleColor={rheologyWorkspace.cycleSpecimenColor}
                  onRename={rheologyWorkspace.renameSpecimen}
                  onToggleVisible={rheologyWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    rheologyWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemove={rheologyWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Mapeamento"
                  badge={`${rheologyWorkspace.activeSpecimen.parsedTable.rowCount}×${rheologyWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {rheologyWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {rheologyWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(
                            rheologyWorkspace.activeSpecimen.rawPreview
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
                          onClick={() => rheologyFilePickerRef.current?.click()}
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
                          ref={rheologyFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && rheologyWorkspace.activeSpecimen) {
                              const targetId = rheologyWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                rheologyWorkspace.replaceSpecimenFile(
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
                      preview={rheologyWorkspace.activeSpecimen.rawPreview}
                      overrides={rheologyWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        rheologyWorkspace.updateSpecimenParseOptions(
                          rheologyWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />

                    {rheologyWorkspace.activeSpecimen.parsedTable.columns.length > 0 && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block">
                            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                              {rheologyWorkspace.activeSpecimen.params.mode === 'flow'
                                ? 'Eixo X (γ̇)'
                                : rheologyWorkspace.activeSpecimen.params.oscillatorySubtype ===
                                    'frequency_sweep'
                                  ? 'Eixo X (ω / f)'
                                  : 'Eixo X (γ / τ)'}
                            </span>
                            <AppSelect
                              value={rheologyWorkspace.activeSpecimen.xColIndex}
                              onChange={(e) =>
                                rheologyWorkspace.updateSpecimenColumns(
                                  rheologyWorkspace.activeSpecimen!.id,
                                  Number(e.target.value),
                                  rheologyWorkspace.activeSpecimen!.yColIndex,
                                  rheologyWorkspace.activeSpecimen!.y2ColIndex,
                                )
                              }
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                            >
                              {rheologyWorkspace.activeSpecimen.parsedTable.columns.map(
                                (col) => (
                                  <option key={col.index} value={col.index}>
                                    {col.name}
                                    {col.unit ? ` (${col.unit})` : ''}
                                  </option>
                                ),
                              )}
                            </AppSelect>
                          </label>

                          <label className="block">
                            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                              {rheologyWorkspace.activeSpecimen.params.mode === 'flow'
                                ? rheologyWorkspace.activeSpecimen.params.flowInputType ===
                                  'viscosity'
                                  ? 'Eixo Y (η)'
                                  : 'Eixo Y (τ)'
                                : 'Módulo G′'}
                            </span>
                            <AppSelect
                              value={rheologyWorkspace.activeSpecimen.yColIndex}
                              onChange={(e) =>
                                rheologyWorkspace.updateSpecimenColumns(
                                  rheologyWorkspace.activeSpecimen!.id,
                                  rheologyWorkspace.activeSpecimen!.xColIndex,
                                  Number(e.target.value),
                                  rheologyWorkspace.activeSpecimen!.y2ColIndex,
                                )
                              }
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                            >
                              {rheologyWorkspace.activeSpecimen.parsedTable.columns.map(
                                (col) => (
                                  <option key={col.index} value={col.index}>
                                    {col.name}
                                    {col.unit ? ` (${col.unit})` : ''}
                                  </option>
                                ),
                              )}
                            </AppSelect>
                          </label>
                        </div>

                        {rheologyWorkspace.activeSpecimen.params.mode === 'oscillatory' && (
                          <label className="block">
                            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                              Módulo de Perda (G″)
                            </span>
                            <AppSelect
                              value={rheologyWorkspace.activeSpecimen.y2ColIndex}
                              onChange={(e) =>
                                rheologyWorkspace.updateSpecimenColumns(
                                  rheologyWorkspace.activeSpecimen!.id,
                                  rheologyWorkspace.activeSpecimen!.xColIndex,
                                  rheologyWorkspace.activeSpecimen!.yColIndex,
                                  Number(e.target.value),
                                )
                              }
                              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                            >
                              {rheologyWorkspace.activeSpecimen.parsedTable.columns.map(
                                (col) => (
                                  <option key={col.index} value={col.index}>
                                    {col.name}
                                    {col.unit ? ` (${col.unit})` : ''}
                                  </option>
                                ),
                              )}
                            </AppSelect>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                </SidebarSection>

                <RheologyParamsPanel
                  params={rheologyWorkspace.activeSpecimen.params}
                  onChangeParams={(nextParams) => {
                    const prev = rheologyWorkspace.activeSpecimen!.params;
                    if (nextParams.mode !== prev.mode) {
                      setRheologyPlotOptions((p) => ({
                        ...p,
                        oscSecondaryOverlay: 'none',
                        axisLimits: {
                          xMin: null,
                          xMax: null,
                          yMin: null,
                          yMax: null,
                        },
                      }));
                    }
                    rheologyWorkspace.updateSpecimenParams(
                      rheologyWorkspace.activeSpecimen!.id,
                      nextParams,
                    );
                  }}
                  onApplyToAll={
                    rheologyWorkspace.specimens.length >= 2
                      ? () =>
                          rheologyWorkspace.applyParamsToAll(
                            rheologyWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {rheologyWorkspace.activeSpecimen.result && (
                  <RheologyResultsCards
                    sampleName={rheologyWorkspace.activeSpecimen.name}
                    result={rheologyWorkspace.activeSpecimen.result}
                  />
                )}

                <RheologyPlotSvg
                  ref={rheologySvgRef}
                  series={rheologyPlotSeries}
                  options={rheologyPlotOptions}
                  onChangeOptions={setRheologyPlotOptions}
                  activeSampleName={rheologyWorkspace.activeSpecimen.name}
                />

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Reologia"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        {
                          id: 'details',
                          label:
                            rheologyWorkspace.activeSpecimen.params.mode === 'flow'
                              ? 'Modelos & Diagnóstico'
                              : 'Viscoelasticidade & Diagnóstico',
                        },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = rheologyActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setRheologyActiveTab(tab.id)}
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
                    {rheologyActiveTab === 'details' && (
                      <div className="space-y-4">
                        {rheologyWorkspace.activeSpecimen.result && (
                          <RheologyDataTable
                            sampleName={rheologyWorkspace.activeSpecimen.name}
                            result={rheologyWorkspace.activeSpecimen.result}
                            onSelectFlowModel={(modelId) => {
                              const active = rheologyWorkspace.activeSpecimen;
                              if (!active) return;
                              rheologyWorkspace.updateSpecimenParams(active.id, {
                                ...active.params,
                                model: modelId,
                              });
                            }}
                          />
                        )}
                        <WarningsPanel warnings={combinedRheologyWarnings} />
                      </div>
                    )}

                    {rheologyActiveTab === 'export' &&
                      (rheologyWorkspace.activeSpecimen.result ? (
                        <RheologyExportPanel
                          svgRef={rheologySvgRef}
                          sampleName={rheologyWorkspace.activeSpecimen.name}
                          result={rheologyWorkspace.activeSpecimen.result}
                          title={rheologyPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setRheologyPlotOptions((prev) => ({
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

                    {rheologyActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={rheologyMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isViscometry ? (
          !viscometryWorkspace.activeSample ? (
            <WelcomeLanding
              techniqueId="viscometry"
              onFilesSelected={(files) => {
                void handleViscometryFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectViscometrySample={handleSelectViscometrySample}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={viscometryWorkspace.samples.map((s) => ({
                    id: s.id,
                    name: s.name,
                    fileName: s.fileName,
                    color: s.color,
                    visible: s.visible,
                    includeInStats: true,
                  }))}
                  activeSpecimenId={viscometryWorkspace.activeSample.id}
                  onSelect={(id) => viscometryWorkspace.setActiveSampleId(id)}
                  onAddFiles={(files) => {
                    void handleViscometryFilesAdded(files);
                  }}
                  onCycleColor={viscometryWorkspace.cycleSampleColor}
                  onRename={viscometryWorkspace.renameSample}
                  onToggleVisible={viscometryWorkspace.toggleSampleVisibility}
                  onToggleIncludeInStats={() => {}}
                  onRemove={viscometryWorkspace.removeSample}
                  onClearAll={handleRequestNewSession}
                />

                <ViscometryParamsPanel
                  params={viscometryWorkspace.activeSample.params}
                  onChangeParams={(nextParams) =>
                    viscometryWorkspace.updateSampleParams(
                      viscometryWorkspace.activeSample!.id,
                      nextParams,
                    )
                  }
                  hasPinnedColumn={
                    viscometryWorkspace.activeSample.hasPinnedColumn
                  }
                  pinnedCount={viscometryWorkspace.activeSample.pinnedCount}
                  totalRows={viscometryWorkspace.activeSample.totalRows}
                  parsedTable={viscometryWorkspace.activeSample.parsedTable}
                  xColIndex={viscometryWorkspace.activeSample.xColIndex}
                  yColIndex={viscometryWorkspace.activeSample.yColIndex}
                  onChangeColumns={(nx, ny) =>
                    viscometryWorkspace.updateSampleColumns(
                      viscometryWorkspace.activeSample!.id,
                      nx,
                      ny,
                    )
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {viscometryWorkspace.activeSample.result ? (
                  <ViscometryResultsCards
                    sampleName={viscometryWorkspace.activeSample.name}
                    result={viscometryWorkspace.activeSample.result}
                  />
                ) : (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
                    {viscometryWorkspace.activeSample.computeError ??
                      'Não foi possível processar esta amostra.'}
                  </div>
                )}

                {viscometryPlotSeries.length > 0 && (
                  <ViscometryPlotSvg
                    ref={viscometrySvgRef}
                    series={viscometryPlotSeries}
                    options={viscometryPlotOptions}
                    onChangeOptions={setViscometryPlotOptions}
                    activeSampleName={viscometryWorkspace.activeSample.name}
                  />
                )}

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Viscosimetria"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Viscosimetria & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = viscometryActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setViscometryActiveTab(tab.id)}
                          className={`relative cursor-pointer px-4 py-2.5 text-base font-semibold transition-colors ${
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
                    {viscometryActiveTab === 'details' &&
                      (viscometryWorkspace.activeSample.result ? (
                        <ViscometryDataTable
                          sampleName={viscometryWorkspace.activeSample.name}
                          result={viscometryWorkspace.activeSample.result}
                          comparisonEntries={viscometryComparisonEntries}
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {viscometryWorkspace.activeSample.computeError ??
                            'Corrija os dados de entrada para visualizar o diagnóstico.'}
                        </p>
                      ))}

                    {viscometryActiveTab === 'export' &&
                      (viscometryWorkspace.activeSample.result ? (
                        <ViscometryExportPanel
                          svgRef={viscometrySvgRef}
                          sampleName={viscometryWorkspace.activeSample.name}
                          result={viscometryWorkspace.activeSample.result}
                          comparisonEntries={viscometryComparisonEntries}
                          title={viscometryPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setViscometryPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os dados de entrada para habilitar a exportação.
                        </p>
                      ))}

                    {viscometryActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={viscometryMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isTribology ? (
          !tribologyWorkspace.activeSample ? (
            <WelcomeLanding
              techniqueId="tribology"
              onFilesSelected={(files) => {
                void handleTribologyFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectTribologySample={handleSelectTribologySample}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={tribologyWorkspace.samples.map((s) => ({
                    id: s.id,
                    name: s.name,
                    fileName: s.fileName,
                    color: s.color,
                    visible: s.visible,
                    includeInStats: true,
                  }))}
                  activeSpecimenId={tribologyWorkspace.activeSample.id}
                  onSelect={(id) => tribologyWorkspace.setActiveSampleId(id)}
                  onAddFiles={(files) => {
                    void handleTribologyFilesAdded(files);
                  }}
                  onCycleColor={tribologyWorkspace.cycleSampleColor}
                  onRename={tribologyWorkspace.renameSample}
                  onToggleVisible={tribologyWorkspace.toggleSampleVisibility}
                  onToggleIncludeInStats={() => {}}
                  onRemove={tribologyWorkspace.removeSample}
                  onClearAll={handleRequestNewSession}
                />

                <TribologyParamsPanel
                  params={tribologyWorkspace.activeSample.params}
                  onChangeParams={(nextParams) =>
                    tribologyWorkspace.updateSampleParams(
                      tribologyWorkspace.activeSample!.id,
                      nextParams,
                    )
                  }
                  parsedTable={tribologyWorkspace.activeSample.parsedTable}
                  hasRawText={tribologyWorkspace.activeSample.rawText !== null}
                  xColIndex={tribologyWorkspace.activeSample.xColIndex}
                  yColIndex={tribologyWorkspace.activeSample.yColIndex}
                  onChangeColumns={(nx, ny) =>
                    tribologyWorkspace.updateSampleColumns(
                      tribologyWorkspace.activeSample!.id,
                      nx,
                      ny,
                    )
                  }
                  delimiterOverride={
                    tribologyWorkspace.activeSample.delimiterOverride
                  }
                  decimalOverride={
                    tribologyWorkspace.activeSample.decimalOverride
                  }
                  onChangeParseOverrides={(delim, dec) =>
                    tribologyWorkspace.updateSampleParseOverrides(
                      tribologyWorkspace.activeSample!.id,
                      delim,
                      dec,
                    )
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {tribologyWorkspace.activeSample.result ? (
                  <TribologyResultsCards
                    sampleName={tribologyWorkspace.activeSample.name}
                    result={tribologyWorkspace.activeSample.result}
                  />
                ) : (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
                    {tribologyWorkspace.activeSample.computeError ??
                      'Não foi possível processar esta amostra.'}
                  </div>
                )}

                {tribologyPlotSeries.length > 0 && (
                  <TribologyPlotSvg
                    ref={tribologySvgRef}
                    series={tribologyPlotSeries}
                    options={tribologyPlotOptions}
                    onChangeOptions={setTribologyPlotOptions}
                    activeSampleName={tribologyWorkspace.activeSample.name}
                  />
                )}

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Tribologia & Usinagem"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = tribologyActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setTribologyActiveTab(tab.id)}
                          className={`relative cursor-pointer px-4 py-2.5 text-base font-semibold transition-colors ${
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
                    {tribologyActiveTab === 'details' &&
                      (tribologyWorkspace.activeSample.result ? (
                        <TribologyDataTable
                          sampleName={tribologyWorkspace.activeSample.name}
                          result={tribologyWorkspace.activeSample.result}
                          comparisonEntries={tribologyComparisonEntries}
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {tribologyWorkspace.activeSample.computeError ??
                            'Corrija os dados de entrada para visualizar o diagnóstico.'}
                        </p>
                      ))}

                    {tribologyActiveTab === 'export' &&
                      (tribologyWorkspace.activeSample.result ? (
                        <TribologyExportPanel
                          svgRef={tribologySvgRef}
                          sampleName={tribologyWorkspace.activeSample.name}
                          result={tribologyWorkspace.activeSample.result}
                          comparisonEntries={tribologyComparisonEntries}
                          title={tribologyPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setTribologyPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os dados de entrada para habilitar a exportação.
                        </p>
                      ))}

                    {tribologyActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={tribologyMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isXyFit ? (
          !xyfitWorkspace.activeSample ? (
            <WelcomeLanding
              techniqueId="xyfit"
              onFilesSelected={(files) => {
                void handleXyFitFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectXyFitSample={handleSelectXyFitSample}
            />
          ) : (
            <div
              onDragEnter={handleXyFitDragEnter}
              onDragOver={handleXyFitDragOver}
              onDragLeave={handleXyFitDragLeave}
              onDrop={handleXyFitDrop}
              className={`relative grid grid-cols-1 gap-4 rounded-xl transition-colors lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start ${
                xyfitDragDepth > 0
                  ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-sky-400'
                  : ''
              }`}
            >
              {xyfitDragDepth > 0 && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/80 backdrop-blur-[1px] dark:border-sky-400 dark:bg-sky-950/70">
                  <div className="rounded-lg border border-blue-200 bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-sm dark:border-sky-800 dark:bg-[#111827] dark:text-sky-300">
                    Solte o arquivo CSV/TXT para carregar no Ajuste XY / ISO GUM
                  </div>
                </div>
              )}

              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={xyfitWorkspace.samples.map((s) => ({
                    id: s.id,
                    name: s.name,
                    fileName: s.fileName,
                    color: s.color,
                    visible: s.visible,
                    includeInStats: true,
                  }))}
                  activeSpecimenId={xyfitWorkspace.activeSample.id}
                  onSelect={(id) => xyfitWorkspace.setActiveSampleId(id)}
                  onAddFiles={(files) => {
                    void handleXyFitFilesAdded(files);
                  }}
                  onCycleColor={xyfitWorkspace.cycleSampleColor}
                  onRename={xyfitWorkspace.renameSample}
                  onToggleVisible={xyfitWorkspace.toggleSampleVisibility}
                  onToggleIncludeInStats={() => {}}
                  onRemove={xyfitWorkspace.removeSample}
                  onClearAll={handleRequestNewSession}
                />

                <XyFitParamsPanel
                  params={xyfitWorkspace.activeSample.params}
                  onChangeParams={(nextParams) =>
                    xyfitWorkspace.updateSampleParams(
                      xyfitWorkspace.activeSample!.id,
                      nextParams,
                    )
                  }
                  onSelectPreset={handleSelectXyFitSample}
                  parsedTable={xyfitWorkspace.activeSample.parsedTable}
                  hasRawText={xyfitWorkspace.activeSample.rawText !== null}
                  xColIndex={xyfitWorkspace.activeSample.xColIndex}
                  yColIndex={xyfitWorkspace.activeSample.yColIndex}
                  sigmaYColIndex={xyfitWorkspace.activeSample.sigmaYColIndex}
                  sigmaXColIndex={xyfitWorkspace.activeSample.sigmaXColIndex}
                  onChangeColumns={(nx, ny, nsy, nsx) =>
                    xyfitWorkspace.updateSampleColumns(
                      xyfitWorkspace.activeSample!.id,
                      nx,
                      ny,
                      nsy,
                      nsx,
                    )
                  }
                  delimiterOverride={
                    xyfitWorkspace.activeSample.delimiterOverride
                  }
                  decimalOverride={xyfitWorkspace.activeSample.decimalOverride}
                  onChangeParseOverrides={(delim, dec) =>
                    xyfitWorkspace.updateSampleParseOverrides(
                      xyfitWorkspace.activeSample!.id,
                      delim,
                      dec,
                    )
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {xyfitWorkspace.activeSample.result ? (
                  <XyFitResultsCards
                    sampleName={xyfitWorkspace.activeSample.name}
                    result={xyfitWorkspace.activeSample.result}
                  />
                ) : (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
                    {xyfitWorkspace.activeSample.computeError ??
                      'Não foi possível processar esta análise.'}
                  </div>
                )}

                {xyfitWorkspace.activeSample.result && (
                  <XyFitPlotSvg
                    ref={xyfitSvgRef}
                    result={xyfitWorkspace.activeSample.result}
                    color={xyfitWorkspace.activeSample.color}
                    options={xyfitPlotOptions}
                    onChangeOptions={setXyFitPlotOptions}
                    activeSampleName={xyfitWorkspace.activeSample.name}
                  />
                )}

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Ajuste XY & Incerteza"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = xyfitActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setXyFitActiveTab(tab.id)}
                          className={`relative cursor-pointer px-4 py-2.5 text-base font-semibold transition-colors ${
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
                    {xyfitActiveTab === 'details' &&
                      (xyfitWorkspace.activeSample.result ? (
                        <XyFitDataTable
                          sampleName={xyfitWorkspace.activeSample.name}
                          result={xyfitWorkspace.activeSample.result}
                          comparisonEntries={xyfitComparisonEntries}
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {xyfitWorkspace.activeSample.computeError ??
                            'Corrija os dados de entrada para visualizar o diagnóstico.'}
                        </p>
                      ))}

                    {xyfitActiveTab === 'export' &&
                      (xyfitWorkspace.activeSample.result ? (
                        <XyFitExportPanel
                          svgRef={xyfitSvgRef}
                          sampleName={xyfitWorkspace.activeSample.name}
                          result={xyfitWorkspace.activeSample.result}
                          comparisonEntries={xyfitComparisonEntries}
                          title={xyfitPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setXyFitPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os dados de entrada para habilitar a exportação.
                        </p>
                      ))}

                    {xyfitActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={xyfitMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isElectromag ? (
          !electromagWorkspace.activeSample ? (
            <WelcomeLanding
              techniqueId="electromag"
              onFilesSelected={(files) => {
                void handleElectromagFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectElectromagSample={handleSelectElectromagSample}
            />
          ) : (
            <div
              onDragEnter={handleElectromagDragEnter}
              onDragOver={handleElectromagDragOver}
              onDragLeave={handleElectromagDragLeave}
              onDrop={handleElectromagDrop}
              className={`relative grid grid-cols-1 gap-4 rounded-xl transition-colors lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start ${
                electromagDragDepth > 0
                  ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-sky-400'
                  : ''
              }`}
            >
              {electromagDragDepth > 0 && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/80 backdrop-blur-[1px] dark:border-sky-400 dark:bg-sky-950/70">
                  <div className="rounded-lg border border-blue-200 bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-sm dark:border-sky-800 dark:bg-[#111827] dark:text-sky-300">
                    Solte o arquivo CSV/TXT para carregar em Propriedades Elétricas & Magnéticas
                  </div>
                </div>
              )}

              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={electromagWorkspace.samples.map((s) => ({
                    id: s.id,
                    name: s.name,
                    fileName: s.fileName,
                    color: s.color,
                    visible: s.visible,
                    includeInStats: true,
                  }))}
                  activeSpecimenId={electromagWorkspace.activeSample.id}
                  onSelect={(id) => electromagWorkspace.setActiveSampleId(id)}
                  onAddFiles={(files) => {
                    void handleElectromagFilesAdded(files);
                  }}
                  onCycleColor={electromagWorkspace.cycleSampleColor}
                  onRename={electromagWorkspace.renameSample}
                  onToggleVisible={electromagWorkspace.toggleSampleVisibility}
                  onToggleIncludeInStats={() => {}}
                  onRemove={electromagWorkspace.removeSample}
                  onClearAll={handleRequestNewSession}
                />

                <ElectromagParamsPanel
                  params={electromagWorkspace.activeSample.params}
                  onChangeParams={(nextParams) =>
                    electromagWorkspace.updateSampleParams(
                      electromagWorkspace.activeSample!.id,
                      nextParams,
                    )
                  }
                  onSelectPreset={handleSelectElectromagSample}
                  parsedTable={electromagWorkspace.activeSample.parsedTable}
                  hasRawText={electromagWorkspace.activeSample.rawText !== null}
                  xColIndex={electromagWorkspace.activeSample.xColIndex}
                  yColIndex={electromagWorkspace.activeSample.yColIndex}
                  onChangeColumns={(nx, ny) =>
                    electromagWorkspace.updateSampleColumns(
                      electromagWorkspace.activeSample!.id,
                      nx,
                      ny,
                    )
                  }
                  delimiterOverride={
                    electromagWorkspace.activeSample.delimiterOverride
                  }
                  decimalOverride={
                    electromagWorkspace.activeSample.decimalOverride
                  }
                  onChangeParseOverrides={(delim, dec) =>
                    electromagWorkspace.updateSampleParseOverrides(
                      electromagWorkspace.activeSample!.id,
                      delim,
                      dec,
                    )
                  }
                  varistorScale={electromagPlotOptions.varistorScale}
                  onChangeVaristorScale={(nextScale) =>
                    setElectromagPlotOptions((prev) => ({
                      ...prev,
                      varistorScale: nextScale,
                      axisLimits: { ...DEFAULT_ELECTROMAG_PLOT_OPTIONS.axisLimits },
                    }))
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {electromagWorkspace.activeSample.result ? (
                  <ElectromagResultsCards
                    sampleName={electromagWorkspace.activeSample.name}
                    result={electromagWorkspace.activeSample.result}
                  />
                ) : (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
                    {electromagWorkspace.activeSample.computeError ??
                      'Não foi possível processar esta análise.'}
                  </div>
                )}

                {electromagWorkspace.activeSample.result && (
                  <ElectromagPlotSvg
                    ref={electromagSvgRef}
                    result={electromagWorkspace.activeSample.result}
                    color={electromagWorkspace.activeSample.color}
                    options={electromagPlotOptions}
                    onChangeOptions={setElectromagPlotOptions}
                    activeSampleName={electromagWorkspace.activeSample.name}
                  />
                )}

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Propriedades Elétricas e Magnéticas"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = electromagActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setElectromagActiveTab(tab.id)}
                          className={`relative cursor-pointer px-4 py-2.5 text-base font-semibold transition-colors ${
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
                    {electromagActiveTab === 'details' &&
                      (electromagWorkspace.activeSample.result ? (
                        <ElectromagDataTable
                          sampleName={electromagWorkspace.activeSample.name}
                          result={electromagWorkspace.activeSample.result}
                          comparisonEntries={electromagComparisonEntries}
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {electromagWorkspace.activeSample.computeError ??
                            'Corrija os dados de entrada para visualizar o diagnóstico.'}
                        </p>
                      ))}

                    {electromagActiveTab === 'export' &&
                      (electromagWorkspace.activeSample.result ? (
                        <ElectromagExportPanel
                          svgRef={electromagSvgRef}
                          sampleName={electromagWorkspace.activeSample.name}
                          result={electromagWorkspace.activeSample.result}
                          comparisonEntries={electromagComparisonEntries}
                          title={electromagPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setElectromagPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os dados de entrada para habilitar a exportação.
                        </p>
                      ))}

                    {electromagActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={electromagMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isElectrochem ? (
          !electrochemWorkspace.activeSample ? (
            <WelcomeLanding
              techniqueId="electrochem"
              onFilesSelected={(files) => {
                void handleElectrochemFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectElectrochemSample={handleSelectElectrochemSample}
            />
          ) : (
            <div
              onDragEnter={handleElectrochemDragEnter}
              onDragOver={handleElectrochemDragOver}
              onDragLeave={handleElectrochemDragLeave}
              onDrop={handleElectrochemDrop}
              className={`relative grid grid-cols-1 gap-4 rounded-xl transition-colors lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start ${
                electrochemDragDepth > 0
                  ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-sky-400'
                  : ''
              }`}
            >
              {electrochemDragDepth > 0 && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/80 backdrop-blur-[1px] dark:border-sky-400 dark:bg-sky-950/70">
                  <div className="rounded-lg border border-blue-200 bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-sm dark:border-sky-800 dark:bg-[#111827] dark:text-sky-300">
                    Solte o arquivo CSV/TXT para carregar em Corrosão & Eletroquímica
                  </div>
                </div>
              )}

              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={electrochemWorkspace.samples.map((s) => ({
                    id: s.id,
                    name: s.name,
                    fileName: s.fileName,
                    color: s.color,
                    visible: s.visible,
                    includeInStats: true,
                  }))}
                  activeSpecimenId={electrochemWorkspace.activeSample.id}
                  onSelect={(id) => electrochemWorkspace.setActiveSampleId(id)}
                  onAddFiles={(files) => {
                    void handleElectrochemFilesAdded(files);
                  }}
                  onCycleColor={electrochemWorkspace.cycleSampleColor}
                  onRename={electrochemWorkspace.renameSample}
                  onToggleVisible={electrochemWorkspace.toggleSampleVisibility}
                  onToggleIncludeInStats={() => {}}
                  onRemove={electrochemWorkspace.removeSample}
                  onClearAll={handleRequestNewSession}
                />

                <ElectrochemParamsPanel
                  params={electrochemWorkspace.activeSample.params}
                  onChangeParams={(nextParams) =>
                    electrochemWorkspace.updateSampleParams(
                      electrochemWorkspace.activeSample!.id,
                      nextParams,
                    )
                  }
                  onSelectPreset={handleSelectElectrochemSample}
                  parsedTable={electrochemWorkspace.activeSample.parsedTable}
                  hasRawText={electrochemWorkspace.activeSample.rawText !== null}
                  xColIndex={electrochemWorkspace.activeSample.xColIndex}
                  yColIndex={electrochemWorkspace.activeSample.yColIndex}
                  zColIndex={electrochemWorkspace.activeSample.zColIndex}
                  onChangeColumns={(nx, ny, nz) =>
                    electrochemWorkspace.updateSampleColumns(
                      electrochemWorkspace.activeSample!.id,
                      nx,
                      ny,
                      nz,
                    )
                  }
                  delimiterOverride={
                    electrochemWorkspace.activeSample.delimiterOverride
                  }
                  decimalOverride={
                    electrochemWorkspace.activeSample.decimalOverride
                  }
                  onChangeParseOverrides={(delim, dec) =>
                    electrochemWorkspace.updateSampleParseOverrides(
                      electrochemWorkspace.activeSample!.id,
                      delim,
                      dec,
                    )
                  }
                  eisView={electrochemPlotOptions.eisView}
                  onChangeEisView={(nextView) =>
                    setElectrochemPlotOptions((prev) => ({
                      ...prev,
                      eisView: nextView,
                      axisLimits: { ...DEFAULT_ELECTROCHEM_PLOT_OPTIONS.axisLimits },
                    }))
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {electrochemWorkspace.activeSample.result ? (
                  <ElectrochemResultsCards
                    sampleName={electrochemWorkspace.activeSample.name}
                    result={electrochemWorkspace.activeSample.result}
                  />
                ) : (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
                    {electrochemWorkspace.activeSample.computeError ??
                      'Não foi possível processar esta análise.'}
                  </div>
                )}

                {electrochemWorkspace.activeSample.result && (
                  <ElectrochemPlotSvg
                    ref={electrochemSvgRef}
                    result={electrochemWorkspace.activeSample.result}
                    color={electrochemWorkspace.activeSample.color}
                    options={electrochemPlotOptions}
                    onChangeOptions={setElectrochemPlotOptions}
                    activeSampleName={electrochemWorkspace.activeSample.name}
                  />
                )}

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Corrosão e Eletroquímica"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = electrochemActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setElectrochemActiveTab(tab.id)}
                          className={`relative cursor-pointer px-4 py-2.5 text-base font-semibold transition-colors ${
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
                    {electrochemActiveTab === 'details' &&
                      (electrochemWorkspace.activeSample.result ? (
                        <ElectrochemDataTable
                          sampleName={electrochemWorkspace.activeSample.name}
                          result={electrochemWorkspace.activeSample.result}
                          comparisonEntries={electrochemComparisonEntries}
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {electrochemWorkspace.activeSample.computeError ??
                            'Corrija os dados de entrada para visualizar o diagnóstico.'}
                        </p>
                      ))}

                    {electrochemActiveTab === 'export' &&
                      (electrochemWorkspace.activeSample.result ? (
                        <ElectrochemExportPanel
                          svgRef={electrochemSvgRef}
                          sampleName={electrochemWorkspace.activeSample.name}
                          result={electrochemWorkspace.activeSample.result}
                          comparisonEntries={electrochemComparisonEntries}
                          title={electrochemPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setElectrochemPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os dados de entrada para habilitar a exportação.
                        </p>
                      ))}

                    {electrochemActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={electrochemMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isMechTests ? (
          !mechtestsWorkspace.activeSample ? (
            <WelcomeLanding
              techniqueId="mechtests"
              onFilesSelected={(files) => {
                void handleMechTestsFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectMechTestsSample={handleSelectMechTestsSample}
            />
          ) : (
            <div
              onDragEnter={handleMechTestsDragEnter}
              onDragOver={handleMechTestsDragOver}
              onDragLeave={handleMechTestsDragLeave}
              onDrop={handleMechTestsDrop}
              className={`relative grid grid-cols-1 gap-4 rounded-xl transition-colors lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start ${
                mechtestsDragDepth > 0
                  ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-sky-400'
                  : ''
              }`}
            >
              {mechtestsDragDepth > 0 && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/80 backdrop-blur-[1px] dark:border-sky-400 dark:bg-sky-950/70">
                  <div className="rounded-lg border border-blue-200 bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-sm dark:border-sky-800 dark:bg-[#111827] dark:text-sky-300">
                    Solte o arquivo CSV/TXT para carregar em Ensaios Mecânicos Complementares
                  </div>
                </div>
              )}

              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={mechtestsWorkspace.samples.map((s) => ({
                    id: s.id,
                    name: s.name,
                    fileName: s.fileName,
                    color: s.color,
                    visible: s.visible,
                    includeInStats: true,
                  }))}
                  activeSpecimenId={mechtestsWorkspace.activeSample.id}
                  onSelect={(id) => mechtestsWorkspace.setActiveSampleId(id)}
                  onAddFiles={(files) => {
                    void handleMechTestsFilesAdded(files);
                  }}
                  onCycleColor={mechtestsWorkspace.cycleSampleColor}
                  onRename={mechtestsWorkspace.renameSample}
                  onToggleVisible={mechtestsWorkspace.toggleSampleVisibility}
                  onToggleIncludeInStats={() => {}}
                  onRemove={mechtestsWorkspace.removeSample}
                  onClearAll={handleRequestNewSession}
                />

                <MechTestsParamsPanel
                  params={mechtestsWorkspace.activeSample.params}
                  onChangeParams={(nextParams) =>
                    mechtestsWorkspace.updateSampleParams(
                      mechtestsWorkspace.activeSample!.id,
                      nextParams,
                    )
                  }
                  onSelectPreset={handleSelectMechTestsSample}
                  parsedTable={mechtestsWorkspace.activeSample.parsedTable}
                  hasRawText={mechtestsWorkspace.activeSample.rawText !== null}
                  xColIndex={mechtestsWorkspace.activeSample.xColIndex}
                  yColIndex={mechtestsWorkspace.activeSample.yColIndex}
                  runoutColIndex={
                    mechtestsWorkspace.activeSample.runoutColIndex
                  }
                  onChangeColumns={(nx, ny, nro) =>
                    mechtestsWorkspace.updateSampleColumns(
                      mechtestsWorkspace.activeSample!.id,
                      nx,
                      ny,
                      nro,
                    )
                  }
                  delimiterOverride={
                    mechtestsWorkspace.activeSample.delimiterOverride
                  }
                  decimalOverride={
                    mechtestsWorkspace.activeSample.decimalOverride
                  }
                  onChangeParseOverrides={(delim, dec) =>
                    mechtestsWorkspace.updateSampleParseOverrides(
                      mechtestsWorkspace.activeSample!.id,
                      delim,
                      dec,
                    )
                  }
                  fatigueYScale={mechtestsPlotOptions.fatigueYScale}
                  onChangeFatigueYScale={(nextScale) =>
                    setMechTestsPlotOptions((prev) => ({
                      ...prev,
                      fatigueYScale: nextScale,
                    }))
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {mechtestsWorkspace.activeSample.result ? (
                  <MechTestsResultsCards
                    sampleName={mechtestsWorkspace.activeSample.name}
                    result={mechtestsWorkspace.activeSample.result}
                  />
                ) : (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200">
                    {mechtestsWorkspace.activeSample.computeError ??
                      'Não foi possível processar esta análise.'}
                  </div>
                )}

                {mechtestsWorkspace.activeSample.result && (
                  <MechTestsPlotSvg
                    ref={mechtestsSvgRef}
                    result={mechtestsWorkspace.activeSample.result}
                    color={mechtestsWorkspace.activeSample.color}
                    options={mechtestsPlotOptions}
                    onChangeOptions={setMechTestsPlotOptions}
                    activeSampleName={mechtestsWorkspace.activeSample.name}
                  />
                )}

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Ensaios Mecânicos"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = mechtestsActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setMechTestsActiveTab(tab.id)}
                          className={`relative cursor-pointer px-4 py-2.5 text-base font-semibold transition-colors ${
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
                    {mechtestsActiveTab === 'details' &&
                      (mechtestsWorkspace.activeSample.result ? (
                        <MechTestsDataTable
                          sampleName={mechtestsWorkspace.activeSample.name}
                          result={mechtestsWorkspace.activeSample.result}
                          comparisonEntries={mechtestsComparisonEntries}
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {mechtestsWorkspace.activeSample.computeError ??
                            'Corrija os dados de entrada para visualizar o diagnóstico.'}
                        </p>
                      ))}

                    {mechtestsActiveTab === 'export' &&
                      (mechtestsWorkspace.activeSample.result ? (
                        <MechTestsExportPanel
                          svgRef={mechtestsSvgRef}
                          sampleName={mechtestsWorkspace.activeSample.name}
                          result={mechtestsWorkspace.activeSample.result}
                          comparisonEntries={mechtestsComparisonEntries}
                          title={mechtestsPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setMechTestsPlotOptions((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                        />
                      ) : (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Corrija os dados de entrada para habilitar a exportação.
                        </p>
                      ))}

                    {mechtestsActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={mechtestsMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isTmaDta ? (
          !tmadtaWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="tmadta"
              onFilesSelected={(files) => {
                void handleTmaDtaFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectTmaDtaSample={handleSelectTmaDtaSample}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={tmadtaWorkspace.specimens}
                  activeSpecimenId={tmadtaWorkspace.activeSpecimen.id}
                  onSelect={(id) => tmadtaWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleTmaDtaFilesAdded(files);
                  }}
                  onCycleColor={tmadtaWorkspace.cycleSpecimenColor}
                  onRename={tmadtaWorkspace.renameSpecimen}
                  onToggleVisible={tmadtaWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    tmadtaWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemove={tmadtaWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Mapeamento"
                  badge={`${tmadtaWorkspace.activeSpecimen.parsedTable.rowCount}×${tmadtaWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {tmadtaWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {tmadtaWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(
                            tmadtaWorkspace.activeSpecimen.rawPreview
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
                          onClick={() => tmadtaFilePickerRef.current?.click()}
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
                          ref={tmadtaFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && tmadtaWorkspace.activeSpecimen) {
                              const targetId = tmadtaWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                tmadtaWorkspace.replaceSpecimenFile(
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
                      preview={tmadtaWorkspace.activeSpecimen.rawPreview}
                      overrides={tmadtaWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        tmadtaWorkspace.updateSpecimenParseOptions(
                          tmadtaWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />

                    {tmadtaWorkspace.activeSpecimen.parsedTable.columns.length > 0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo X (Temperatura)
                          </span>
                          <AppSelect
                            value={tmadtaWorkspace.activeSpecimen.xColIndex}
                            onChange={(e) =>
                              tmadtaWorkspace.updateSpecimenColumns(
                                tmadtaWorkspace.activeSpecimen!.id,
                                Number(e.target.value),
                                tmadtaWorkspace.activeSpecimen!.yColIndex,
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {tmadtaWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </AppSelect>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (Sinal)
                          </span>
                          <AppSelect
                            value={tmadtaWorkspace.activeSpecimen.yColIndex}
                            onChange={(e) =>
                              tmadtaWorkspace.updateSpecimenColumns(
                                tmadtaWorkspace.activeSpecimen!.id,
                                tmadtaWorkspace.activeSpecimen!.xColIndex,
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {tmadtaWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </AppSelect>
                        </label>
                      </div>
                    )}
                  </div>
                </SidebarSection>

                <TmaDtaParamsPanel
                  params={tmadtaWorkspace.activeSpecimen.params}
                  onChangeParams={(nextParams) => {
                    const prev = tmadtaWorkspace.activeSpecimen!.params;
                    if (nextParams.mode !== prev.mode) {
                      setTmaDtaPlotOptions((p) => ({
                        ...p,
                        showDiffCteSubplot: nextParams.showDiffCte,
                        axisLimits: {
                          xMin: null,
                          xMax: null,
                          yMin: null,
                          yMax: null,
                        },
                      }));
                    } else if (nextParams.showDiffCte !== prev.showDiffCte) {
                      setTmaDtaPlotOptions((p) => ({
                        ...p,
                        showDiffCteSubplot: nextParams.showDiffCte,
                      }));
                    }
                    tmadtaWorkspace.updateSpecimenParams(
                      tmadtaWorkspace.activeSpecimen!.id,
                      nextParams,
                    );
                  }}
                  onApplyToAll={
                    tmadtaWorkspace.specimens.length >= 2
                      ? () =>
                          tmadtaWorkspace.applyParamsToAll(
                            tmadtaWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {tmadtaWorkspace.activeSpecimen.result && (
                  <TmaDtaResultsCards
                    sampleName={tmadtaWorkspace.activeSpecimen.name}
                    result={tmadtaWorkspace.activeSpecimen.result}
                  />
                )}

                <TmaDtaPlotSvg
                  ref={tmadtaSvgRef}
                  series={tmadtaPlotSeries}
                  options={{
                    ...tmadtaPlotOptions,
                    showDiffCteSubplot: tmadtaWorkspace.activeSpecimen.params.showDiffCte,
                  }}
                  onChangeOptions={(nextOpts) => {
                    setTmaDtaPlotOptions(nextOpts);
                    const active = tmadtaWorkspace.activeSpecimen;
                    if (
                      active &&
                      nextOpts.showDiffCteSubplot !== active.params.showDiffCte
                    ) {
                      tmadtaWorkspace.updateSpecimenParams(active.id, {
                        ...active.params,
                        showDiffCte: nextOpts.showDiffCteSubplot,
                      });
                    }
                  }}
                  activeSampleName={tmadtaWorkspace.activeSpecimen.name}
                />

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de TMA / DTA"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = tmadtaActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setTmaDtaActiveTab(tab.id)}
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
                    {tmadtaActiveTab === 'details' && (
                      <div className="space-y-4">
                        {tmadtaWorkspace.activeSpecimen.result && (
                          <TmaDtaDataTable
                            sampleName={tmadtaWorkspace.activeSpecimen.name}
                            result={tmadtaWorkspace.activeSpecimen.result}
                          />
                        )}
                        <WarningsPanel warnings={combinedTmaDtaWarnings} />
                      </div>
                    )}

                    {tmadtaActiveTab === 'export' &&
                      (tmadtaWorkspace.activeSpecimen.result ? (
                        <TmaDtaExportPanel
                          svgRef={tmadtaSvgRef}
                          sampleName={tmadtaWorkspace.activeSpecimen.name}
                          result={tmadtaWorkspace.activeSpecimen.result}
                          title={tmadtaPlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setTmaDtaPlotOptions((prev) => ({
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

                    {tmadtaActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={tmadtaMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isLuminescence ? (
          !luminescenceWorkspace.activeSpecimen ? (
            <WelcomeLanding
              techniqueId="luminescence"
              onFilesSelected={(files) => {
                void handleLuminescenceFilesAdded(files);
              }}
              onSelectSample={handleSelectSample}
              onSelectLuminescenceSample={handleSelectLuminescenceSample}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
              <aside className="space-y-3">
                <SpecimensListPanel
                  specimens={luminescenceWorkspace.specimens}
                  activeSpecimenId={luminescenceWorkspace.activeSpecimen.id}
                  onSelect={(id) => luminescenceWorkspace.setActiveSpecimenId(id)}
                  onAddFiles={(files) => {
                    void handleLuminescenceFilesAdded(files);
                  }}
                  onCycleColor={luminescenceWorkspace.cycleSpecimenColor}
                  onRename={luminescenceWorkspace.renameSpecimen}
                  onToggleVisible={luminescenceWorkspace.toggleSpecimenVisibility}
                  onToggleIncludeInStats={
                    luminescenceWorkspace.toggleSpecimenIncludeInStats
                  }
                  onRemove={luminescenceWorkspace.removeSpecimen}
                  onClearAll={handleRequestNewSession}
                />

                <SidebarSection
                  title="Arquivo & Mapeamento"
                  badge={`${luminescenceWorkspace.activeSpecimen.parsedTable.rowCount}×${luminescenceWorkspace.activeSpecimen.parsedTable.columns.length}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {luminescenceWorkspace.activeSpecimen.parsedTable.fileName}
                        </div>
                        <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                          {luminescenceWorkspace.activeSpecimen.parsedTable.encoding} ·{' '}
                          {(
                            luminescenceWorkspace.activeSpecimen.rawPreview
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
                          onClick={() => luminescenceFilePickerRef.current?.click()}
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
                          ref={luminescenceFilePickerRef}
                          type="file"
                          accept={SCIENTIFIC_FILE_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file && luminescenceWorkspace.activeSpecimen) {
                              const targetId = luminescenceWorkspace.activeSpecimen.id;
                              void readScientificFile(file).then((result) => {
                                luminescenceWorkspace.replaceSpecimenFile(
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
                      preview={luminescenceWorkspace.activeSpecimen.rawPreview}
                      overrides={luminescenceWorkspace.activeSpecimen.parseOptions}
                      onChangeOverrides={(next) =>
                        luminescenceWorkspace.updateSpecimenParseOptions(
                          luminescenceWorkspace.activeSpecimen!.id,
                          next,
                        )
                      }
                    />

                    {luminescenceWorkspace.activeSpecimen.parsedTable.columns.length > 0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo X
                          </span>
                          <AppSelect
                            value={luminescenceWorkspace.activeSpecimen.xColIndex}
                            onChange={(e) =>
                              luminescenceWorkspace.updateSpecimenColumns(
                                luminescenceWorkspace.activeSpecimen!.id,
                                Number(e.target.value),
                                luminescenceWorkspace.activeSpecimen!.yColIndex,
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {luminescenceWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </AppSelect>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y
                          </span>
                          <AppSelect
                            value={luminescenceWorkspace.activeSpecimen.yColIndex}
                            onChange={(e) =>
                              luminescenceWorkspace.updateSpecimenColumns(
                                luminescenceWorkspace.activeSpecimen!.id,
                                luminescenceWorkspace.activeSpecimen!.xColIndex,
                                Number(e.target.value),
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                          >
                            {luminescenceWorkspace.activeSpecimen.parsedTable.columns.map(
                              (col) => (
                                <option key={col.index} value={col.index}>
                                  {col.name}
                                  {col.unit ? ` (${col.unit})` : ''}
                                </option>
                              ),
                            )}
                          </AppSelect>
                        </label>
                      </div>
                    )}
                  </div>
                </SidebarSection>

                <LuminescenceParamsPanel
                  params={luminescenceWorkspace.activeSpecimen.params}
                  detectedPeaks={
                    luminescenceWorkspace.activeSpecimen.result?.spectrum?.peaks ?? []
                  }
                  allSpecimens={luminescenceWorkspace.specimens}
                  onChangeParams={(nextParams) => {
                    const prevMode = luminescenceWorkspace.activeSpecimen!.params.mode;
                    if (nextParams.mode !== prevMode) {
                      setLuminescencePlotOptions((prev) => ({
                        ...prev,
                        lifetimeLogY: nextParams.logScaleY,
                        axisLimits: {
                          xMin: null,
                          xMax: null,
                          yMin: null,
                          yMax: null,
                        },
                      }));
                    } else if (
                      nextParams.logScaleY !==
                      luminescenceWorkspace.activeSpecimen!.params.logScaleY
                    ) {
                      setLuminescencePlotOptions((prev) => ({
                        ...prev,
                        lifetimeLogY: nextParams.logScaleY,
                      }));
                    }
                    luminescenceWorkspace.updateSpecimenParams(
                      luminescenceWorkspace.activeSpecimen!.id,
                      nextParams,
                    );
                  }}
                  onApplyToAll={
                    luminescenceWorkspace.specimens.length >= 2
                      ? () =>
                          luminescenceWorkspace.applyParamsToAll(
                            luminescenceWorkspace.activeSpecimen!.id,
                          )
                      : undefined
                  }
                  onBuildQuenchingFromBatch={(entries, unit, extractMode, targetWl) => {
                    const created =
                      luminescenceWorkspace.createQuenchingFromSpectrumBatch(
                        entries,
                        unit,
                        extractMode,
                        targetWl,
                      );
                    if (created) {
                      setLuminescencePlotOptions((prev) => ({
                        ...prev,
                        title: created.name,
                        quenchingView: 'stern_volmer',
                        axisLimits: {
                          xMin: null,
                          xMax: null,
                          yMin: null,
                          yMax: null,
                        },
                      }));
                    }
                  }}
                />
              </aside>

              <div className="min-w-0 space-y-3.5">
                {luminescenceWorkspace.activeSpecimen.result && (
                  <LuminescenceResultsCards
                    sampleName={luminescenceWorkspace.activeSpecimen.name}
                    result={luminescenceWorkspace.activeSpecimen.result}
                  />
                )}

                <LuminescencePlotSvg
                  ref={luminescenceSvgRef}
                  series={luminescencePlotSeries}
                  options={{
                    ...luminescencePlotOptions,
                    lifetimeLogY: luminescenceWorkspace.activeSpecimen.params.logScaleY,
                  }}
                  onChangeOptions={(nextOpts) => {
                    setLuminescencePlotOptions(nextOpts);
                    const active = luminescenceWorkspace.activeSpecimen;
                    if (
                      active &&
                      nextOpts.lifetimeLogY !== active.params.logScaleY
                    ) {
                      luminescenceWorkspace.updateSpecimenParams(active.id, {
                        ...active.params,
                        logScaleY: nextOpts.lifetimeLogY,
                      });
                    }
                  }}
                  activeSampleName={luminescenceWorkspace.activeSpecimen.name}
                />

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Luminescência"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = luminescenceActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setLuminescenceActiveTab(tab.id)}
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
                    {luminescenceActiveTab === 'details' && (
                      <div className="space-y-4">
                        {luminescenceWorkspace.activeSpecimen.result && (
                          <LuminescenceDataTable
                            sampleName={luminescenceWorkspace.activeSpecimen.name}
                            result={luminescenceWorkspace.activeSpecimen.result}
                          />
                        )}
                        <WarningsPanel warnings={combinedLuminescenceWarnings} />
                      </div>
                    )}

                    {luminescenceActiveTab === 'export' &&
                      (luminescenceWorkspace.activeSpecimen.result ? (
                        <LuminescenceExportPanel
                          svgRef={luminescenceSvgRef}
                          sampleName={luminescenceWorkspace.activeSpecimen.name}
                          result={luminescenceWorkspace.activeSpecimen.result}
                          title={luminescencePlotOptions.title}
                          onChangeTitle={(nextTitle) =>
                            setLuminescencePlotOptions((prev) => ({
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

                    {luminescenceActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={luminescenceMethodology} />
                    )}
                  </div>
                </section>
              </div>
            </div>
          )
        ) : isRaman ? (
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
                          <AppSelect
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
                          </AppSelect>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (Intensidade)
                          </span>
                          <AppSelect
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
                          </AppSelect>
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
          <div className="space-y-3.5">
            {/* Alternador discreto de sub-workspace dentro da aba TGA / DSC */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
                <button
                  type="button"
                  onClick={() => setThermalSubWorkspace('curves')}
                  className={`cursor-pointer rounded px-3 py-1 text-xs font-semibold transition-colors ${
                    thermalSubWorkspace === 'curves'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Curvas TGA / DSC
                </button>
                <button
                  type="button"
                  onClick={() => setThermalSubWorkspace('kinetics')}
                  className={`cursor-pointer rounded px-3 py-1 text-xs font-semibold transition-colors ${
                    thermalSubWorkspace === 'kinetics'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Cinética Térmica
                </button>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {thermalSubWorkspace === 'curves'
                  ? 'Termogravimetria (TGA/DTG) e Calorimetria Exploratória Diferencial (DSC)'
                  : 'Kissinger (ASTM E698) · Isoconversional OFW (ASTM E1641) / KAS · Avrami / JMAK'}
              </span>
            </div>

            {thermalSubWorkspace === 'kinetics' ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
                <aside>
                  <KineticsParamsPanel workspace={thermalKineticsWorkspace} />
                </aside>

                <div
                  className={`relative min-w-0 space-y-3.5 rounded-lg transition-all ${
                    kineticsIsDragging
                      ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-sky-400 dark:ring-offset-[#0B1120]'
                      : ''
                  }`}
                  onDragEnter={handleKineticsDragEnter}
                  onDragOver={handleKineticsDragOver}
                  onDragLeave={handleKineticsDragLeave}
                  onDrop={handleKineticsDrop}
                >
                  <input
                    ref={kineticsFileInputRef}
                    type="file"
                    accept=".csv,.txt,.tsv,.dat"
                    multiple={
                      thermalKineticsWorkspace.mode === 'isoconversional'
                    }
                    className="hidden"
                    onChange={(e) => {
                      const selected = Array.from(e.target.files ?? []);
                      if (selected.length > 0) {
                        void handleKineticsFilesImport(selected);
                      }
                      e.target.value = '';
                    }}
                  />

                  {/* Overlay translúcido global durante drag-and-drop */}
                  {kineticsIsDragging && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-blue-500 bg-blue-50/85 px-6 text-center backdrop-blur-[1px] dark:border-sky-400 dark:bg-sky-950/80">
                      <Upload className="h-9 w-9 text-blue-600 dark:text-sky-300" />
                      <p className="mt-2 text-sm font-semibold text-blue-900 dark:text-sky-100">
                        {thermalKineticsWorkspace.mode === 'isoconversional'
                          ? 'Solte os arquivos CSV/TXT para adicionar curvas (β)'
                          : thermalKineticsWorkspace.hasData
                            ? 'Solte o arquivo CSV/TXT para substituir os dados atuais'
                            : thermalKineticsWorkspace.mode === 'kissinger'
                              ? 'Solte o arquivo CSV/TXT (β, Tp) aqui'
                              : 'Solte o arquivo CSV/TXT (Tempo × X ou Fluxo de Calor) aqui'}
                      </p>
                      <p className="mt-1 text-xs text-blue-700/90 dark:text-sky-300/90">
                        Formatos aceitos: .csv, .txt, .tsv, .dat
                      </p>
                    </div>
                  )}

                  {kineticsDropError && (
                    <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                      {kineticsDropError}
                    </div>
                  )}

                  {thermalKineticsWorkspace.result ? (
                    <>
                      <KineticsResultsCards
                        sampleName={thermalKineticsWorkspace.activeSampleName}
                        result={thermalKineticsWorkspace.result}
                      />

                      <KineticsPlotSvg
                        ref={thermalKineticsSvgRef}
                        result={thermalKineticsWorkspace.result}
                        options={kineticsPlotOptions}
                        onChangeOptions={setKineticsPlotOptions}
                        activeSampleName={
                          thermalKineticsWorkspace.activeSampleName
                        }
                      />

                      <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                        <div
                          role="tablist"
                          aria-label="Ferramentas complementares de Cinética Térmica"
                          className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                        >
                          {(
                            [
                              {
                                id: 'details',
                                label: `Resultados & Diagnóstico (${thermalKineticsWorkspace.result.warnings.length})`,
                              },
                              { id: 'export', label: 'Exportar' },
                              {
                                id: 'methodology',
                                label: 'Metodologia & Normas',
                              },
                            ] as const
                          ).map((tab) => {
                            const active = kineticsActiveTab === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setKineticsActiveTab(tab.id)}
                                className={`relative cursor-pointer px-4 py-2.5 text-base font-semibold transition-colors ${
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
                          {kineticsActiveTab === 'details' && (
                            <div className="space-y-4">
                              <WarningsPanel
                                warnings={[
                                  ...thermalKineticsWorkspace.parseWarnings,
                                  ...thermalKineticsWorkspace.result.warnings,
                                ]}
                              />
                              <KineticsDataTable
                                sampleName={
                                  thermalKineticsWorkspace.activeSampleName
                                }
                                result={thermalKineticsWorkspace.result}
                              />
                            </div>
                          )}

                          {kineticsActiveTab === 'export' && (
                            <KineticsExportPanel
                              svgRef={thermalKineticsSvgRef}
                              sampleName={
                                thermalKineticsWorkspace.activeSampleName
                              }
                              result={thermalKineticsWorkspace.result}
                              title={kineticsPlotOptions.title}
                              onChangeTitle={(nextTitle) =>
                                setKineticsPlotOptions((prev) => ({
                                  ...prev,
                                  title: nextTitle,
                                }))
                              }
                            />
                          )}

                          {kineticsActiveTab === 'methodology' && (
                            <MethodologyPanel methodology={thermalMethodology} />
                          )}
                        </div>
                      </section>
                    </>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => kineticsFileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          kineticsFileInputRef.current?.click();
                        }
                      }}
                      className={`cursor-pointer rounded-lg border-2 border-dashed p-10 text-center transition-colors ${
                        kineticsIsDragging
                          ? 'border-blue-500 bg-blue-50/60 dark:border-sky-400 dark:bg-sky-950/30'
                          : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50/70 dark:border-slate-700 dark:bg-[#111827] dark:hover:border-sky-500/70 dark:hover:bg-[#1A2234]/50'
                      }`}
                    >
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-sky-950/60 dark:text-sky-400">
                        <Upload className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                        Pronto para Análise de Cinética Térmica
                      </h3>
                      <p className="mx-auto mt-1.5 max-w-lg text-sm font-medium text-slate-700 dark:text-slate-200">
                        {thermalKineticsWorkspace.mode === 'kissinger'
                          ? 'Arraste um CSV/TXT (β, Tp) aqui ou clique para selecionar'
                          : thermalKineticsWorkspace.mode === 'isoconversional'
                            ? 'Arraste 3 ou mais arquivos CSV/TXT (um por taxa β) aqui ou clique para selecionar'
                            : 'Arraste um CSV/TXT (Tempo × X ou Fluxo de Calor) aqui ou clique para selecionar'}
                      </p>
                      <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                        Formatos suportados: .csv, .txt, .tsv, .dat — ou edite
                        parâmetros diretamente no painel à esquerda.
                      </p>
                      <div className="mt-4 flex justify-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const preset = getKineticsPresetsByMode(
                              thermalKineticsWorkspace.mode,
                            )[0];
                            if (preset) {
                              handleSelectThermalKineticsSample(preset);
                            }
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-950/70"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Carregar preset calibrado
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : !thermalWorkspace.activeSpecimen ? (
              <WelcomeLanding
                techniqueId="thermal"
                onFilesSelected={(files) => {
                  void handleThermalFilesAdded(files);
                }}
                onSelectSample={handleSelectSample}
                onSelectThermalSample={handleSelectThermalSample}
                onSelectThermalKineticsSample={
                  handleSelectThermalKineticsSample
                }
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
            )}
          </div>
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
                          <AppSelect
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
                          </AppSelect>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (%T / A)
                          </span>
                          <AppSelect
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
                          </AppSelect>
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
                          <AppSelect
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
                          </AppSelect>
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                            Eixo Y (Intensidade)
                          </span>
                          <AppSelect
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
                          </AppSelect>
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
                  ref={uvvisSvgRef}
                  series={uvvisPlotSeries}
                  viewMode={uvvisViewMode}
                  onChangeViewMode={setUvVisViewMode}
                  config={uvvisPlotConfig}
                  onChangeConfig={setUvVisPlotConfig}
                  activeSampleName={uvvisWorkspace.activeSpecimen.name}
                />

                <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div
                    role="tablist"
                    aria-label="Ferramentas complementares de Espectroscopia UV-Vis"
                    className="flex flex-wrap border-b border-slate-200/80 bg-slate-50/70 px-2 pt-1.5 dark:border-slate-800 dark:bg-[#1A2234]/40"
                  >
                    {(
                      [
                        { id: 'details', label: 'Resultados & Diagnóstico' },
                        { id: 'export', label: 'Exportar' },
                        { id: 'methodology', label: 'Metodologia & Normas' },
                      ] as const
                    ).map((tab) => {
                      const active = uvvisActiveTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setUvVisActiveTab(tab.id)}
                          className={`-mb-px border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors ${
                            active
                              ? 'border-blue-600 text-blue-700 dark:border-sky-400 dark:text-sky-300'
                              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="p-4">
                    {uvvisActiveTab === 'details' && (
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
                    )}

                    {uvvisActiveTab === 'export' &&
                      uvvisWorkspace.activeSpecimen.result && (
                        <UvVisExportPanel
                          svgRef={uvvisSvgRef}
                          sampleName={uvvisWorkspace.activeSpecimen.name}
                          params={uvvisWorkspace.activeSpecimen.params}
                          result={uvvisWorkspace.activeSpecimen.result}
                          viewMode={uvvisViewMode}
                          title={uvvisPlotConfig.title}
                          onChangeTitle={(nextTitle) =>
                            setUvVisPlotConfig((prev) => ({
                              ...prev,
                              title: nextTitle,
                            }))
                          }
                          batchItems={uvvisWorkspace.visibleBatchItems}
                          batchSummary={uvvisWorkspace.batchSummary}
                        />
                      )}

                    {uvvisActiveTab === 'methodology' && (
                      <MethodologyPanel methodology={uvvisMethodology} />
                    )}
                  </div>
                </section>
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
        </ErrorBoundary>
      </main>

      <StandardsModal
        open={standardsModalOpen}
        onClose={() => setStandardsModalOpen(false)}
        techniqueName={activeTechnique.name}
        methodology={activeTechnique.methodology}
      />

      <SessionNotebookDrawer
        open={notebookDrawerOpen}
        onClose={() => setNotebookDrawerOpen(false)}
        entries={notebookEntries}
        storageError={notebookStorageError}
        onUpdateEntry={handleUpdateNotebookEntry}
        onRemoveEntry={handleRemoveNotebookEntry}
        onClearAll={handleClearNotebook}
        onImportEntries={handleImportNotebookEntries}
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
