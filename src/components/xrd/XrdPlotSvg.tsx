import { scaleLinear } from 'd3-scale';
import {
  Download,
  Image as ImageIcon,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  forwardRef,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  exportPngFile,
  exportSvgFile,
  sanitizeFileNameBase,
} from '../../core/export/index.ts';
import {
  createOccupancyGrid,
  estimateLabelWidth,
  LabelPill,
  placeFloatingBox,
  placeSmartLabels,
  SciText,
  type GridPoint,
  type SmartLabelInput,
} from '../../core/plot/index.ts';
import type { XrdResult } from '../../modules/xrd/index.ts';
import type { AxisLimits, LineWidthOption } from '../plot/types.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export type XrdMultiSampleMode = 'overlay' | 'stacked';

export interface XrdPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: XrdResult;
  isActive: boolean;
}

export interface XrdPlotDisplayOptions {
  multiSampleMode: XrdMultiSampleMode;
  showGrid: boolean;
  showBaseline: boolean;
  showPeakMarkers: boolean;
  showFittedProfiles: boolean;
  publicationMode: boolean;
  title: string;
  lineWidth: LineWidthOption;
  axisLimits: AxisLimits;
}

export const DEFAULT_XRD_PLOT_OPTIONS: XrdPlotDisplayOptions = {
  multiSampleMode: 'overlay',
  showGrid: true,
  showBaseline: false,
  showPeakMarkers: true,
  showFittedProfiles: false,
  publicationMode: false,
  title: '',
  lineWidth: 2,
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface XrdPlotSvgProps {
  series: readonly XrdPlotSeriesEntry[];
  options: XrdPlotDisplayOptions;
  onChangeOptions: (next: XrdPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 450;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";
const EXPORT_WIDTH_MM = 160;
const EXPORT_HEIGHT_MM = 100;

const LINE_WIDTH_OPTIONS: ReadonlyArray<{
  value: LineWidthOption;
  label: string;
}> = [
  { value: 1.5, label: '1,5 px' },
  { value: 2, label: '2,0 px' },
  { value: 2.5, label: '2,5 px' },
  { value: 3, label: '3,0 px' },
];

function buildPolylinePath(
  xs: readonly number[],
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  yOffset = 0,
): string {
  if (xs.length === 0) return '';
  let d = '';
  let started = false;
  for (let i = 0; i < xs.length; i += 1) {
    const px = xScale(xs[i]);
    const py = yScale(ys[i] + yOffset);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    d += !started
      ? `M${px.toFixed(2)},${py.toFixed(2)}`
      : `L${px.toFixed(2)},${py.toFixed(2)}`;
    started = true;
  }
  return d;
}

function interpolateBaselineAt(
  twoThetaDeg: readonly number[],
  baseline: readonly number[],
  x: number,
): number {
  const n = twoThetaDeg.length;
  if (n === 0) return 0;
  if (x <= twoThetaDeg[0]) return baseline[0];
  if (x >= twoThetaDeg[n - 1]) return baseline[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (twoThetaDeg[mid] <= x) lo = mid;
    else hi = mid;
  }
  const dx = twoThetaDeg[hi] - twoThetaDeg[lo];
  if (dx <= 1e-12) return baseline[lo];
  const t = (x - twoThetaDeg[lo]) / dx;
  return baseline[lo] + t * (baseline[hi] - baseline[lo]);
}

function formatTickValue(value: number, span: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  if (span < 0.05) return value.toFixed(3).replace('.', ',');
  if (span < 2) return value.toFixed(2).replace('.', ',');
  if (span < 20) return value.toFixed(1).replace('.', ',');
  return Math.round(value).toString();
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(4, maxChars - 1))}…`;
}

/**
 * Gráfico SVG científico de publicação para Difração de Raios X (DRX),
 * com modos Sobreposto e Empilhado (Offset), linha de base, marcadores de pico
 * anticolisão, perfis ajustados e exportação fiel em SVG/PNG.
 */
export const XrdPlotSvg = forwardRef<SVGSVGElement, XrdPlotSvgProps>(
  function XrdPlotSvg(
    { series, options, onChangeOptions, activeSampleName },
    ref,
  ) {
    const internalSvgRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(
      ref,
      () => internalSvgRef.current as SVGSVGElement,
      [],
    );

    const clipId = useId();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [isExportingPng, setIsExportingPng] = useState(false);

    const activeEntry = series.find((s) => s.isActive) ?? series[0] ?? null;
    const isStacked =
      options.multiSampleMode === 'stacked' && series.length >= 1;

    const customCount = useMemo(() => {
      let count = 0;
      if (options.title.trim().length > 0) count += 1;
      if (options.axisLimits.xMin !== null) count += 1;
      if (options.axisLimits.xMax !== null) count += 1;
      if (options.axisLimits.yMin !== null) count += 1;
      if (options.axisLimits.yMax !== null) count += 1;
      if (options.lineWidth !== DEFAULT_XRD_PLOT_OPTIONS.lineWidth) count += 1;
      return count;
    }, [options]);

    const updateAxisLimit = <K extends keyof AxisLimits>(
      key: K,
      value: AxisLimits[K],
    ) => {
      onChangeOptions({
        ...options,
        axisLimits: {
          ...options.axisLimits,
          [key]: value,
        },
      });
    };

    const resetAxisLimits = () => {
      onChangeOptions({
        ...options,
        axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
      });
    };

    const handleExportSvg = () => {
      if (!internalSvgRef.current) return;
      const base = sanitizeFileNameBase(
        activeSampleName ||
          (series.length > 1 ? 'difratograma_drx_lote' : 'difratograma_drx'),
      );
      exportSvgFile(internalSvgRef.current, {
        widthMm: EXPORT_WIDTH_MM,
        heightMm: EXPORT_HEIGHT_MM,
        fileName: `${base}_drx.svg`,
      });
    };

    const handleExportPng = async () => {
      if (!internalSvgRef.current || isExportingPng) return;
      setIsExportingPng(true);
      try {
        const base = sanitizeFileNameBase(
          activeSampleName ||
            (series.length > 1 ? 'difratograma_drx_lote' : 'difratograma_drx'),
        );
        await exportPngFile(internalSvgRef.current, {
          widthMm: EXPORT_WIDTH_MM,
          heightMm: EXPORT_HEIGHT_MM,
          dpi: 300,
          fileName: `${base}_drx_300dpi.png`,
        });
      } finally {
        setIsExportingPng(false);
      }
    };

    const maxStackedChars = series.reduce(
      (m, s) => Math.max(m, truncateText(s.name, 22).length),
      8,
    );
    const stackedRightMargin = Math.min(
      185,
      Math.max(120, Math.round(maxStackedChars * 6.6 + 26)),
    );

    const margin = {
      top: options.title.trim().length > 0 ? 32 : 20,
      right: isStacked && series.length > 1 ? stackedRightMargin : 22,
      bottom: 56,
      left: isStacked && series.length > 1 ? 54 : 74,
    };
    const innerWidth = SVG_WIDTH - margin.left - margin.right;
    const innerHeight = SVG_HEIGHT - margin.top - margin.bottom;

    const plotData = useMemo(() => {
      if (series.length === 0) return null;

      // No modo empilhado preserva ordem da lista; no sobreposto desenha a ativa por último (em cima)
      const ordered = isStacked
        ? [...series]
        : [
            ...series.filter((s) => !s.isActive),
            ...series.filter((s) => s.isActive),
          ];

      const allX: number[] = [];
      const spans: number[] = [];
      const mins: number[] = [];
      const maxs: number[] = [];

      const rawCurves = ordered.map((entry) => {
        const xs = entry.result.twoThetaDeg;
        const ys = options.showBaseline
          ? entry.result.intensityTotalNormalized
          : entry.result.intensityCorrected;
        const baseYs = entry.result.baselineNormalized;

        allX.push(...xs);
        let yMin = Infinity;
        let yMax = -Infinity;
        for (let i = 0; i < ys.length; i += 1) {
          if (ys[i] < yMin) yMin = ys[i];
          if (ys[i] > yMax) yMax = ys[i];
          if (options.showBaseline) {
            if (baseYs[i] < yMin) yMin = baseYs[i];
            if (baseYs[i] > yMax) yMax = baseYs[i];
          }
        }
        if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
          yMin = 0;
          yMax = 1;
        }
        const span = Math.max(1e-6, yMax - yMin);
        mins.push(yMin);
        maxs.push(yMax);
        spans.push(span);

        return { entry, xs, ys, baseYs, yMin, yMax, span };
      });

      const maxSpan = spans.length > 0 ? Math.max(...spans) : 1;
      const stackGap = maxSpan * 0.22;

      const offsets = new Array<number>(rawCurves.length).fill(0);
      if (isStacked && rawCurves.length > 1) {
        let cursor = -mins[0];
        for (let i = 0; i < rawCurves.length; i += 1) {
          if (i === 0) {
            offsets[i] = cursor;
            cursor += maxs[0] - mins[0] + stackGap;
          } else {
            offsets[i] = cursor - mins[i];
            cursor += maxs[i] - mins[i] + stackGap;
          }
        }
      }

      let globalYMin = Infinity;
      let globalYMax = -Infinity;
      const curves = rawCurves.map((c, idx) => {
        const offset = offsets[idx];
        const shiftedMin = c.yMin + offset;
        const shiftedMax = c.yMax + offset;
        if (shiftedMin < globalYMin) globalYMin = shiftedMin;
        if (shiftedMax > globalYMax) globalYMax = shiftedMax;
        return {
          ...c,
          offset,
        };
      });

      const xMinRaw = allX.length > 0 ? Math.min(...allX) : 10;
      let xMaxRaw = allX.length > 0 ? Math.max(...allX) : 80;
      if (xMaxRaw <= xMinRaw) xMaxRaw = xMinRaw + 1;
      if (!Number.isFinite(globalYMin) || !Number.isFinite(globalYMax)) {
        globalYMin = 0;
        globalYMax = 1;
      }
      if (globalYMax <= globalYMin) {
        globalYMax = globalYMin + 1;
      }

      const xPad = (xMaxRaw - xMinRaw) * 0.025;
      const yTotalSpan = globalYMax - globalYMin;
      const topExtraFactor = options.showPeakMarkers ? 0.16 : 0.08;

      const activeNorm = activeEntry?.result.resolvedParams.normalization ?? 'none';
      const yLabel =
        isStacked && series.length > 1
          ? 'Intensidade (deslocada, u.a.)'
          : activeNorm === 'max100'
            ? 'Intensidade Relativa (%)'
            : activeNorm === 'max1'
              ? 'Intensidade Normalizada (u.a.)'
              : 'Intensidade (u.a.)';

      return {
        curves,
        xLabel: '2θ (°)',
        yLabel,
        autoXDomain: [xMinRaw - xPad, xMaxRaw + xPad] as [number, number],
        autoYDomain: [
          globalYMin - yTotalSpan * 0.04,
          globalYMax + yTotalSpan * topExtraFactor,
        ] as [number, number],
      };
    }, [series, isStacked, options.showBaseline, options.showPeakMarkers, activeEntry]);

    const finalDomains = useMemo(() => {
      if (!plotData) {
        return {
          xDomain: [10, 80] as [number, number],
          yDomain: [0, 1] as [number, number],
        };
      }
      const { xMin, xMax, yMin, yMax } = options.axisLimits;
      const cxMin = xMin ?? plotData.autoXDomain[0];
      const cxMax = xMax ?? plotData.autoXDomain[1];
      const cyMin = yMin ?? plotData.autoYDomain[0];
      const cyMax = yMax ?? plotData.autoYDomain[1];

      return {
        xDomain:
          Number.isFinite(cxMin) && Number.isFinite(cxMax) && cxMin < cxMax
            ? ([cxMin, cxMax] as [number, number])
            : plotData.autoXDomain,
        yDomain:
          Number.isFinite(cyMin) && Number.isFinite(cyMax) && cyMin < cyMax
            ? ([cyMin, cyMax] as [number, number])
            : plotData.autoYDomain,
      };
    }, [plotData, options.axisLimits]);

    const xScale = scaleLinear()
      .domain(finalDomains.xDomain)
      .range([0, innerWidth]);
    const yScale = scaleLinear()
      .domain(finalDomains.yDomain)
      .range([innerHeight, 0]);

    const xTicks = xScale.ticks(8);
    const yTicks = yScale.ticks(6);
    const xSpan = finalDomains.xDomain[1] - finalDomains.xDomain[0];
    const ySpan = finalDomains.yDomain[1] - finalDomains.yDomain[0];

    const activeCurveItem =
      plotData?.curves.find((c) => c.entry.isActive) ??
      plotData?.curves[0] ??
      null;

    const resolvedTitle = options.title.trim();
    const frameStroke = options.publicationMode ? '#0f172a' : '#334155';
    const frameWidth = options.publicationMode ? 1.25 : 1.05;
    const tickFontSize = options.publicationMode ? 11.5 : 11;
    const axisLabelSize = options.publicationMode ? 13 : 12.5;

    const showOverlayLegend =
      !isStacked && plotData !== null && plotData.curves.length >= 2;
    const legendFontSize = 11.5;
    const legendLineH = 18;
    const legendBoxW =
      showOverlayLegend && plotData
        ? Math.min(
            innerWidth - 24,
            Math.max(
              150,
              ...plotData.curves.map(
                (c) =>
                  estimateLabelWidth(truncateText(c.entry.name, 26), legendFontSize) +
                  42,
              ),
            ),
          )
        : 0;
    const legendBoxH = (plotData?.curves.length ?? 0) * legendLineH + 14;

    // Motor compartilhado de ocupação 2D: todas as curvas, legenda e rótulos 2θ sem colisões
    const plotLayout = useMemo(() => {
      if (!plotData) {
        return {
          legendBox: null,
          peakApexes: [] as Array<{ id: string; px: number; pyApex: number }>,
          smartLabels: [],
        };
      }

      const grid = createOccupancyGrid(innerWidth, innerHeight, 4);

      // 1. Rasteriza TODAS as curvas visíveis (sobreposto e empilhado) e baselines
      for (const curve of plotData.curves) {
        const pts: GridPoint[] = [];
        for (let i = 0; i < curve.xs.length; i += 1) {
          pts.push({ x: xScale(curve.xs[i]), y: yScale(curve.ys[i] + curve.offset) });
        }
        grid.markPolyline(pts, 100, 4);

        if (options.showBaseline) {
          const basePts: GridPoint[] = [];
          for (let i = 0; i < curve.xs.length; i += 1) {
            basePts.push({
              x: xScale(curve.xs[i]),
              y: yScale(curve.baseYs[i] + curve.offset),
            });
          }
          grid.markPolyline(basePts, 75, 2);
        }
      }

      // 2. Posiciona a legenda multi-amostra via placeFloatingBox antes dos rótulos
      const legendBox = showOverlayLegend
        ? placeFloatingBox(
            grid,
            { width: legendBoxW, height: legendBoxH },
            { width: innerWidth, height: innerHeight },
            {
              preferredOrder: [
                'top-right',
                'top-left',
                'bottom-right',
                'bottom-left',
                'top-center',
                'bottom-center',
              ],
              margin: 10,
            },
          )
        : null;

      // 3. Posiciona todos os rótulos de pico 2θ em uma única chamada a placeSmartLabels
      const peakApexes: Array<{ id: string; px: number; pyApex: number }> = [];
      const labelInputs: SmartLabelInput[] = [];

      if (options.showPeakMarkers && activeCurveItem) {
        const { entry, offset } = activeCurveItem;
        const maxNet = entry.result.peaks.reduce(
          (m, pk) => Math.max(m, pk.intensityNet),
          1e-9,
        );
        const peaksSorted = [...entry.result.peaks].sort(
          (a, b) => b.intensityNet - a.intensityNet,
        );

        for (const pk of peaksSorted) {
          const px = xScale(pk.twoThetaDeg);
          if (!Number.isFinite(px) || px < 8 || px > innerWidth - 8) continue;
          const yVal =
            (options.showBaseline
              ? (entry.result.intensityTotalNormalized[pk.index] ??
                  pk.intensityTotal)
              : pk.intensityNet) + offset;
          const pyApex = yScale(yVal);
          if (!Number.isFinite(pyApex) || pyApex < 4 || pyApex > innerHeight - 4) {
            continue;
          }
          const id = `pk-${pk.index}`;
          peakApexes.push({ id, px, pyApex });
          grid.markPoint(px, pyApex, 4, 120);
          labelInputs.push({
            id,
            text: `${formatDisplayNumber(pk.twoThetaDeg, 2)}°`,
            anchorX: px,
            anchorY: pyApex,
            priority: 20 + (pk.intensityNet / maxNet) * 80,
            fontSize: 9.5,
            preferredSide: 'top',
            minOffsetPx: 14,
            maxOffsetPx: 54,
          });
        }
      }

      const smartLabels = placeSmartLabels(
        grid,
        labelInputs,
        { width: innerWidth, height: innerHeight },
        { margin: 6 },
      );

      return { legendBox, peakApexes, smartLabels };
    }, [
      activeCurveItem,
      innerHeight,
      innerWidth,
      legendBoxH,
      legendBoxW,
      options.showBaseline,
      options.showPeakMarkers,
      plotData,
      showOverlayLegend,
      xScale,
      yScale,
    ]);

    return (
      <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra de controles acima do gráfico */}
        <div className="border-b border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              {/* Alternador multi-amostra: Sobreposto vs Empilhado */}
              <div
                role="tablist"
                aria-label="Modo de exibição multi-amostra"
                className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#111827]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={options.multiSampleMode === 'overlay'}
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      multiSampleMode: 'overlay',
                      axisLimits: {
                        ...options.axisLimits,
                        yMin: null,
                        yMax: null,
                      },
                    })
                  }
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                    options.multiSampleMode === 'overlay'
                      ? 'bg-blue-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                  }`}
                >
                  Sobreposto
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={options.multiSampleMode === 'stacked'}
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      multiSampleMode: 'stacked',
                      axisLimits: {
                        ...options.axisLimits,
                        yMin: null,
                        yMax: null,
                      },
                    })
                  }
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                    options.multiSampleMode === 'stacked'
                      ? 'bg-blue-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                  }`}
                >
                  Empilhado (Offset)
                </button>
              </div>

              <Switch
                checked={options.showGrid}
                onChange={(checked) =>
                  onChangeOptions({ ...options, showGrid: checked })
                }
                label="Grade"
              />

              <Switch
                checked={options.showBaseline}
                onChange={(checked) =>
                  onChangeOptions({ ...options, showBaseline: checked })
                }
                label="Linha de base"
              />

              <Switch
                checked={options.showPeakMarkers}
                onChange={(checked) =>
                  onChangeOptions({ ...options, showPeakMarkers: checked })
                }
                label="Marcadores de picos"
              />

              <Switch
                checked={options.showFittedProfiles}
                onChange={(checked) =>
                  onChangeOptions({ ...options, showFittedProfiles: checked })
                }
                label="Perfis ajustados"
              />

              <Switch
                checked={options.publicationMode}
                onChange={(checked) =>
                  onChangeOptions({ ...options, publicationMode: checked })
                }
                label="Publicação"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen((prev) => !prev)}
                aria-expanded={drawerOpen}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  drawerOpen || customCount > 0
                    ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Eixos &amp; Estilo</span>
                {customCount > 0 && (
                  <span className="tabular-nums rounded-full bg-blue-600 px-1.5 text-xs text-white dark:bg-sky-400 dark:text-slate-950">
                    {customCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                disabled={!plotData}
                onClick={handleExportSvg}
                title="Exportar figura vetorial SVG (160×100 mm)"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SVG</span>
              </button>

              <button
                type="button"
                disabled={!plotData || isExportingPng}
                onClick={() => void handleExportPng()}
                title="Exportar PNG 300 DPI"
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isExportingPng ? 'Gerando…' : 'PNG (300 DPI)'}</span>
              </button>
            </div>
          </div>

          {drawerOpen && (
            <div className="mt-3 space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Título do gráfico (opcional)
                  </span>
                  <input
                    type="text"
                    value={options.title}
                    onChange={(e) =>
                      onChangeOptions({ ...options, title: e.target.value })
                    }
                    placeholder="Ex.: Difratograma de Raios X — ZnO"
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Espessura da linha
                  </span>
                  <AppSelect
                    value={options.lineWidth}
                    onChange={(e) =>
                      onChangeOptions({
                        ...options,
                        lineWidth: Number(e.target.value) as LineWidthOption,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
                  >
                    {LINE_WIDTH_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </AppSelect>
                </label>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={resetAxisLimits}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Resetar limites
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    2θ mín (°)
                  </span>
                  <DecimalInput
                    value={options.axisLimits.xMin}
                    decimals={2}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('xMin', v)}
                    onClear={() => updateAxisLimit('xMin', null)}
                    className="w-full"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    2θ máx (°)
                  </span>
                  <DecimalInput
                    value={options.axisLimits.xMax}
                    decimals={2}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('xMax', v)}
                    onClear={() => updateAxisLimit('xMax', null)}
                    className="w-full"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Y mín
                  </span>
                  <DecimalInput
                    value={options.axisLimits.yMin}
                    decimals={2}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('yMin', v)}
                    onClear={() => updateAxisLimit('yMin', null)}
                    className="w-full"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Y máx
                  </span>
                  <DecimalInput
                    value={options.axisLimits.yMax}
                    decimals={2}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('yMax', v)}
                    onClear={() => updateAxisLimit('yMax', null)}
                    className="w-full"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Folha branca editorial do gráfico */}
        <div className="p-3 sm:p-4">
          {plotData ? (
            <>
              <div className="overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
                <svg
                  ref={internalSvgRef}
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                  role="img"
                  aria-label="Difratograma de Raios X"
                  style={{
                    width: '100%',
                    height: 'auto',
                    display: 'block',
                    backgroundColor: '#ffffff',
                    fontFamily: FONT_FAMILY,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <defs>
                    <clipPath id={clipId}>
                      <rect x={0} y={0} width={innerWidth} height={innerHeight} />
                    </clipPath>
                  </defs>

                  <rect
                    data-export-bg="true"
                    x={0}
                    y={0}
                    width={SVG_WIDTH}
                    height={SVG_HEIGHT}
                    fill="#ffffff"
                  />

                  {resolvedTitle.length > 0 && (
                    <SciText
                      text={resolvedTitle}
                      x={margin.left + innerWidth / 2}
                      y={17}
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize={13.5}
                      fontWeight={600}
                      style={{ fontFamily: FONT_FAMILY }}
                    />
                  )}

                  <g transform={`translate(${margin.left}, ${margin.top})`}>
                    {/* Grade discreta */}
                    {options.showGrid && (
                      <g>
                        {xTicks.map((t) => {
                          const px = xScale(t);
                          return (
                            <line
                              key={`gx-${t}`}
                              x1={px}
                              y1={0}
                              x2={px}
                              y2={innerHeight}
                              stroke={options.publicationMode ? '#e2e8f0' : '#f1f5f9'}
                              strokeWidth={0.9}
                            />
                          );
                        })}
                        {!(isStacked && series.length > 1) &&
                          yTicks.map((t) => {
                            const py = yScale(t);
                            return (
                              <line
                                key={`gy-${t}`}
                                x1={0}
                                y1={py}
                                x2={innerWidth}
                                y2={py}
                                stroke={
                                  options.publicationMode ? '#e2e8f0' : '#f1f5f9'
                                }
                                strokeWidth={0.9}
                              />
                            );
                          })}
                      </g>
                    )}

                    {/* Área recortada das curvas */}
                    <g clipPath={`url(#${clipId})`}>
                      {plotData.curves.map((curve) => {
                        const { entry, xs, ys, baseYs, offset } = curve;
                        const isDimmed =
                          !isStacked &&
                          plotData.curves.length > 1 &&
                          !entry.isActive;
                        const strokeW = entry.isActive
                          ? options.lineWidth
                          : Math.max(1.2, options.lineWidth - 0.5);

                        const mainPath = buildPolylinePath(
                          xs,
                          ys,
                          xScale,
                          yScale,
                          offset,
                        );
                        const baselinePath = options.showBaseline
                          ? buildPolylinePath(xs, baseYs, xScale, yScale, offset)
                          : '';

                        return (
                          <g
                            key={entry.id}
                            opacity={isDimmed ? 0.65 : 1}
                          >
                            <path
                              d={mainPath}
                              fill="none"
                              stroke={entry.color}
                              strokeWidth={strokeW}
                              strokeLinejoin="round"
                              strokeLinecap="round"
                            />

                            {options.showBaseline && baselinePath && (
                              <path
                                d={baselinePath}
                                fill="none"
                                stroke={entry.isActive ? '#dc2626' : '#64748b'}
                                strokeWidth={1.3}
                                strokeDasharray="5 3"
                              />
                            )}
                          </g>
                        );
                      })}

                      {/* Perfis ajustados locais da amostra ativa */}
                      {options.showFittedProfiles &&
                        activeCurveItem &&
                        activeCurveItem.entry.result.peaks.map((pk, idx) => {
                          const fitXs = pk.fittedCurve.twoThetaDeg;
                          const fitYs = options.showBaseline
                            ? pk.fittedCurve.intensityNet.map(
                                (val, pIdx) =>
                                  val +
                                  interpolateBaselineAt(
                                    activeCurveItem.xs,
                                    activeCurveItem.baseYs,
                                    fitXs[pIdx],
                                  ),
                              )
                            : pk.fittedCurve.intensityNet;

                          const fitPath = buildPolylinePath(
                            fitXs,
                            fitYs,
                            xScale,
                            yScale,
                            activeCurveItem.offset,
                          );
                          return (
                            <path
                              key={`fit-${pk.index}-${idx}`}
                              d={fitPath}
                              fill="none"
                              stroke="#ea580c"
                              strokeWidth={1.55}
                              strokeDasharray="3 2"
                            />
                          );
                        })}

                      {/* Triângulos indicadores de ápice de pico (dentro do clip) */}
                      {plotLayout.peakApexes.map((mk) => (
                        <polygon
                          key={`pa-${mk.id}`}
                          points={`${mk.px - 3},${mk.pyApex - 7} ${mk.px + 3},${mk.pyApex - 7} ${mk.px},${mk.pyApex - 2}`}
                          fill="#0f172a"
                        />
                      ))}
                    </g>

                    {/* Camada de rótulos 2θ fora do clipPath das curvas */}
                    {plotLayout.smartLabels.length > 0 && (
                      <g>
                        {plotLayout.smartLabels.map((lbl) => (
                          <g key={`pm-${lbl.id}`}>
                            {lbl.leaderLine && (
                              <line
                                x1={lbl.leaderLine.x1}
                                y1={lbl.leaderLine.y1}
                                x2={lbl.leaderLine.x2}
                                y2={lbl.leaderLine.y2}
                                stroke="#64748b"
                                strokeWidth={0.85}
                                strokeDasharray="2 2"
                              />
                            )}
                            <LabelPill
                              x={lbl.x}
                              y={lbl.y}
                              width={lbl.width}
                              height={lbl.height}
                              fillOpacity={0.9}
                            />
                            <SciText
                              text={lbl.text}
                              x={lbl.textX}
                              y={lbl.textY}
                              textAnchor="middle"
                              fill="#0f172a"
                              fontSize={9.5}
                              fontWeight={600}
                              style={{ fontFamily: FONT_FAMILY }}
                            />
                          </g>
                        ))}
                      </g>
                    )}

                    {/* Moldura fechada */}
                    <rect
                      x={0}
                      y={0}
                      width={innerWidth}
                      height={innerHeight}
                      fill="none"
                      stroke={frameStroke}
                      strokeWidth={frameWidth}
                    />

                    {/* Ticks do eixo X */}
                    {xTicks.map((t) => {
                      const px = xScale(t);
                      return (
                        <g key={`xt-${t}`}>
                          <line
                            x1={px}
                            y1={innerHeight}
                            x2={px}
                            y2={innerHeight - 5}
                            stroke={frameStroke}
                            strokeWidth={1}
                          />
                          <line
                            x1={px}
                            y1={0}
                            x2={px}
                            y2={5}
                            stroke={frameStroke}
                            strokeWidth={1}
                          />
                          <text
                            x={px}
                            y={innerHeight + 17}
                            textAnchor="middle"
                            fill="#1e293b"
                            fontSize={tickFontSize}
                            style={{ fontFamily: FONT_FAMILY }}
                          >
                            {formatTickValue(t, xSpan)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Ticks do eixo Y (omitidos quando múltiplas curvas estão empilhadas com offset) */}
                    {!(isStacked && series.length > 1) &&
                      yTicks.map((t) => {
                        const py = yScale(t);
                        return (
                          <g key={`yt-${t}`}>
                            <line
                              x1={0}
                              y1={py}
                              x2={5}
                              y2={py}
                              stroke={frameStroke}
                              strokeWidth={1}
                            />
                            <line
                              x1={innerWidth}
                              y1={py}
                              x2={innerWidth - 5}
                              y2={py}
                              stroke={frameStroke}
                              strokeWidth={1}
                            />
                            <text
                              x={-8}
                              y={py + 3.5}
                              textAnchor="end"
                              fill="#1e293b"
                              fontSize={tickFontSize}
                              style={{ fontFamily: FONT_FAMILY }}
                            >
                              {formatTickValue(t, ySpan)}
                            </text>
                          </g>
                        );
                      })}

                    {/* Legenda adaptativa em modo sobreposto multi-amostra */}
                    {showOverlayLegend && plotData && plotLayout.legendBox && (
                      <g
                        transform={`translate(${plotLayout.legendBox.x}, ${plotLayout.legendBox.y})`}
                      >
                        <rect
                          x={0}
                          y={0}
                          width={plotLayout.legendBox.width}
                          height={plotLayout.legendBox.height}
                          rx={4}
                          fill="#ffffff"
                          fillOpacity={0.93}
                          stroke="#cbd5e1"
                          strokeWidth={0.9}
                        />
                        {plotData.curves.map((c, idx) => {
                          const cy = 15 + idx * legendLineH;
                          return (
                            <g key={`leg-${c.entry.id}`}>
                              <line
                                x1={10}
                                y1={cy - 3.5}
                                x2={26}
                                y2={cy - 3.5}
                                stroke={c.entry.color}
                                strokeWidth={2.2}
                              />
                              <SciText
                                text={truncateText(c.entry.name, 26)}
                                x={32}
                                y={cy}
                                fill="#0f172a"
                                fontSize={legendFontSize}
                                fontWeight={c.entry.isActive ? 600 : 400}
                                style={{ fontFamily: FONT_FAMILY }}
                              />
                            </g>
                          );
                        })}
                      </g>
                    )}

                    {/* Rótulos das amostras em faixa livre à direita no modo Empilhado (Offset) */}
                    {isStacked &&
                      plotData &&
                      plotData.curves.length > 1 &&
                      (() => {
                        const minDy = 14;
                        let prevY = innerHeight + minDy;
                        const labelItems = plotData.curves.map((curve) => {
                          const lastBase = options.showBaseline
                            ? (curve.baseYs[curve.baseYs.length - 1] ?? 0)
                            : (curve.ys[curve.ys.length - 1] ?? 0);
                          const rawY = yScale(lastBase + curve.offset) - 2;
                          const clamped = Math.max(
                            14,
                            Math.min(innerHeight - 6, rawY),
                          );
                          const y = Math.min(clamped, prevY - minDy);
                          const safeY = Math.max(12, y);
                          prevY = safeY;
                          return {
                            id: curve.entry.id,
                            color: curve.entry.color,
                            name: truncateText(curve.entry.name, 22),
                            isActive: curve.entry.isActive,
                            y: safeY,
                          };
                        });

                        return labelItems.map((item) => (
                          <g key={`stk-lbl-${item.id}`}>
                            <line
                              x1={innerWidth + 2}
                              y1={item.y - 3}
                              x2={innerWidth + 8}
                              y2={item.y - 3}
                              stroke={item.color}
                              strokeWidth={2}
                            />
                            <text
                              x={innerWidth + 11}
                              y={item.y}
                              textAnchor="start"
                              fill={item.color}
                              fontSize={10.5}
                              fontWeight={item.isActive ? 700 : 600}
                              style={{ fontFamily: FONT_FAMILY }}
                            >
                              {item.name}
                            </text>
                          </g>
                        ));
                      })()}

                    {/* Rótulo X */}
                    <text
                      x={innerWidth / 2}
                      y={innerHeight + 42}
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize={axisLabelSize}
                      fontWeight={600}
                      style={{ fontFamily: FONT_FAMILY }}
                    >
                      {plotData.xLabel}
                    </text>

                    {/* Rótulo Y */}
                    <text
                      x={isStacked && series.length > 1 ? -28 : -54}
                      y={innerHeight / 2}
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize={axisLabelSize}
                      fontWeight={600}
                      transform={`rotate(-90 ${
                        isStacked && series.length > 1 ? -28 : -54
                      } ${innerHeight / 2})`}
                      style={{ fontFamily: FONT_FAMILY }}
                    >
                      {plotData.yLabel}
                    </text>
                  </g>
                </svg>
              </div>

              {!options.publicationMode && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300">
                    Prévia fiel à exportação
                  </span>
                  <span>
                    {activeEntry
                      ? `${activeEntry.result.radiationLabel} · ${activeEntry.result.pointCount} pontos · Perfil: ${activeEntry.result.resolvedParams.peakProfile}`
                      : ''}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/50 dark:text-slate-300">
              Nenhuma curva visível no momento. Ative o ícone de olho em pelo
              menos uma amostra na barra lateral.
            </div>
          )}
        </div>
      </section>
    );
  },
);
