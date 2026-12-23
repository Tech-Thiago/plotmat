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
  type ExportDpi,
} from '../../core/export/index.ts';
import {
  createOccupancyGrid,
  estimateLabelWidth,
  placeFloatingBox,
  SciText,
  type GridPoint,
  type LegendCorner,
} from '../../core/plot/index.ts';
import type { UvVisComputeResult } from '../../modules/uvvis/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';
import { formatDisplayNumber } from '../upload/localeNumber.ts';
import {
  DEFAULT_PUBLICATION_PLOT_CONFIG,
  type AxisLimits,
  type LegendPosition,
  type LineWidthOption,
} from './types.ts';

export type UvVisPlotViewMode = 'spectrum' | 'tauc';
export type UvVisSpectrumYAxisMode = 'signal' | 'transmittance';

export interface UvVisPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: UvVisComputeResult;
  isActive: boolean;
}

export interface UvVisPlotConfig {
  title: string;
  axisLimits: AxisLimits;
  legendPosition: LegendPosition;
  lineWidth: LineWidthOption;
  showGrid: boolean;
  normalizeSpectrum: boolean;
  showTaucInset: boolean;
}

export const DEFAULT_UVVIS_PLOT_CONFIG: UvVisPlotConfig = {
  title: '',
  axisLimits: { ...DEFAULT_PUBLICATION_PLOT_CONFIG.axisLimits },
  legendPosition: 'top-right',
  lineWidth: 2,
  showGrid: true,
  normalizeSpectrum: false,
  showTaucInset: false,
};

export interface UvVisPlotProps {
  series: readonly UvVisPlotSeriesEntry[];
  viewMode: UvVisPlotViewMode;
  onChangeViewMode: (next: UvVisPlotViewMode) => void;
  config: UvVisPlotConfig;
  onChangeConfig: (next: UvVisPlotConfig) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 450;
const TICK_LEN = 5;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";
const EXPORT_WIDTH_MM = 160;
const EXPORT_HEIGHT_MM = 100;

const LEGEND_POSITIONS: ReadonlyArray<{ value: LegendPosition; label: string }> = [
  { value: 'top-right', label: 'Superior direita' },
  { value: 'top-left', label: 'Superior esquerda' },
  { value: 'bottom-right', label: 'Inferior direita' },
  { value: 'bottom-left', label: 'Inferior esquerda' },
  { value: 'hidden', label: 'Oculta' },
];

const LINE_WIDTH_OPTIONS: ReadonlyArray<{
  value: LineWidthOption;
  label: string;
}> = [
  { value: 1.5, label: '1,5 px' },
  { value: 2, label: '2,0 px' },
  { value: 2.5, label: '2,5 px' },
  { value: 3, label: '3,0 px' },
];

const SELECT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400';

function buildPolylinePath(
  xs: readonly number[],
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
): string {
  if (xs.length === 0) return '';
  let d = '';
  let started = false;
  for (let i = 0; i < xs.length; i += 1) {
    const px = xScale(xs[i]);
    const py = yScale(ys[i]);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    d += !started
      ? `M${px.toFixed(2)},${py.toFixed(2)}`
      : `L${px.toFixed(2)},${py.toFixed(2)}`;
    started = true;
  }
  return d;
}

function formatTickValue(value: number, span: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  if (span < 0.01) return value.toFixed(4).replace('.', ',');
  if (span < 0.1) return value.toFixed(3).replace('.', ',');
  if (span < 2) return value.toFixed(2).replace('.', ',');
  if (span < 20) return value.toFixed(1).replace('.', ',');
  return Math.round(value).toString();
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(4, maxChars - 1))}…`;
}

/**
 * Gráfico SVG científico de publicação para Espectroscopia UV-Vis e Tauc Plot,
 * com exportação direta vetorial (SVG) e rasterizada (PNG 300 e 600 DPI).
 */
export const UvVisPlot = forwardRef<SVGSVGElement, UvVisPlotProps>(
  function UvVisPlot(
    {
      series,
      viewMode,
      onChangeViewMode,
      config,
      onChangeConfig,
      activeSampleName,
    },
    ref,
  ) {
    const svgRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(ref, () => svgRef.current!, []);
    const clipId = useId();
    const insetClipId = useId();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [spectrumYMode, setSpectrumYMode] =
      useState<UvVisSpectrumYAxisMode>('signal');
    const [exportingDpi, setExportingDpi] = useState<ExportDpi | null>(null);

  const canShowTransmittance = useMemo(
    () =>
      series.length > 0 &&
      series.every((entry) => entry.result.transmittancePct !== null),
    [series],
  );

  const hasAnyTauc = useMemo(
    () => series.some((entry) => entry.result.tauc !== null),
    [series],
  );

  const effectiveSpectrumYMode: UvVisSpectrumYAxisMode =
    spectrumYMode === 'transmittance' && canShowTransmittance
      ? 'transmittance'
      : 'signal';

  const activeEntry =
    series.find((s) => s.isActive) ?? series[0] ?? null;

  const customCount = useMemo(() => {
    let count = 0;
    if (config.title.trim().length > 0) count += 1;
    if (config.axisLimits.xMin !== null) count += 1;
    if (config.axisLimits.xMax !== null) count += 1;
    if (config.axisLimits.yMin !== null) count += 1;
    if (config.axisLimits.yMax !== null) count += 1;
    if (config.legendPosition !== DEFAULT_UVVIS_PLOT_CONFIG.legendPosition) {
      count += 1;
    }
    if (config.lineWidth !== DEFAULT_UVVIS_PLOT_CONFIG.lineWidth) count += 1;
    if (config.showGrid !== DEFAULT_UVVIS_PLOT_CONFIG.showGrid) count += 1;
    if (config.normalizeSpectrum) count += 1;
    if (config.showTaucInset) count += 1;
    return count;
  }, [config]);

  const updateAxisLimit = <K extends keyof AxisLimits>(
    key: K,
    value: AxisLimits[K],
  ) => {
    onChangeConfig({
      ...config,
      axisLimits: {
        ...config.axisLimits,
        [key]: value,
      },
    });
  };

  const resetAxisLimits = () => {
    onChangeConfig({
      ...config,
      axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
    });
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const base = sanitizeFileNameBase(
      activeSampleName || (series.length > 1 ? 'espectro_uvvis_lote' : 'espectro_uvvis'),
    );
    const suffix = viewMode === 'tauc' ? '_tauc' : '_espectro';
    exportSvgFile(svgRef.current, {
      widthMm: EXPORT_WIDTH_MM,
      heightMm: EXPORT_HEIGHT_MM,
      fileName: `${base}${suffix}.svg`,
    });
  };

  const handleExportPng = async (dpi: ExportDpi) => {
    if (!svgRef.current || exportingDpi !== null) return;
    setExportingDpi(dpi);
    try {
      const base = sanitizeFileNameBase(
        activeSampleName || (series.length > 1 ? 'espectro_uvvis_lote' : 'espectro_uvvis'),
      );
      const suffix = viewMode === 'tauc' ? '_tauc' : '_espectro';
      await exportPngFile(svgRef.current, {
        widthMm: EXPORT_WIDTH_MM,
        heightMm: EXPORT_HEIGHT_MM,
        dpi,
        fileName: `${base}${suffix}_${dpi}dpi.png`,
      });
    } finally {
      setExportingDpi(null);
    }
  };

  const margin = {
    top: config.title.trim().length > 0 ? 32 : 18,
    right: 24,
    bottom: 58,
    left: 74,
  };
  const innerWidth = SVG_WIDTH - margin.left - margin.right;
  const innerHeight = SVG_HEIGHT - margin.top - margin.bottom;

  const plotData = useMemo(() => {
    if (series.length === 0) return null;

    const allX: number[] = [];
    const allY: number[] = [];

    const orderedSeries = [
      ...series.filter((s) => !s.isActive),
      ...series.filter((s) => s.isActive),
    ];

    if (viewMode === 'spectrum') {
      const curves = orderedSeries.map((entry) => {
        const xs = entry.result.wavelengthNm;
        const rawYs =
          effectiveSpectrumYMode === 'transmittance' &&
          entry.result.transmittancePct
            ? entry.result.transmittancePct
            : entry.result.signalY;

        let normFactor = 1;
        if (config.normalizeSpectrum && rawYs.length > 0) {
          let maxVal = -Infinity;
          for (let i = 0; i < rawYs.length; i += 1) {
            if (rawYs[i] > maxVal) maxVal = rawYs[i];
          }
          if (Number.isFinite(maxVal) && maxVal > 0) {
            normFactor = maxVal;
          }
        }

        const ys =
          config.normalizeSpectrum && normFactor !== 1
            ? rawYs.map((v) => v / normFactor)
            : rawYs;

        allX.push(...xs);
        allY.push(...ys);

        let peakX: number | null = entry.result.lambdaMaxNm;
        let peakY: number | null = entry.result.peakValue;
        if (peakX !== null) {
          const idx = xs.indexOf(peakX);
          if (idx >= 0) {
            peakY = ys[idx];
          } else if (peakY !== null && config.normalizeSpectrum && normFactor !== 1) {
            peakY = peakY / normFactor;
          }
        }

        const legendText =
          peakX !== null
            ? `${truncateText(entry.name, 22)} · λ_max = ${formatDisplayNumber(peakX, 1)} nm`
            : truncateText(entry.name, 26);

        return {
          entry,
          xs,
          ys,
          peakX,
          peakY,
          legendText,
        };
      });

      const xMinRaw = allX.length > 0 ? Math.min(...allX) : 200;
      let xMaxRaw = allX.length > 0 ? Math.max(...allX) : 800;
      const yMinRaw = allY.length > 0 ? Math.min(...allY) : 0;
      let yMaxRaw = allY.length > 0 ? Math.max(...allY) : 1;

      if (xMaxRaw <= xMinRaw) xMaxRaw = xMinRaw + 1;
      if (yMaxRaw <= yMinRaw) yMaxRaw = yMinRaw + 1;

      const xPad = (xMaxRaw - xMinRaw) * 0.03;
      const ySpanRaw = yMaxRaw - yMinRaw;
      const autoYMin = config.normalizeSpectrum
        ? Math.min(0, yMinRaw)
        : effectiveSpectrumYMode === 'transmittance'
          ? Math.max(0, yMinRaw - ySpanRaw * 0.05)
          : yMinRaw >= 0
            ? Math.max(0, yMinRaw - ySpanRaw * 0.04)
            : yMinRaw - ySpanRaw * 0.06;
      const autoYMax = config.normalizeSpectrum
        ? Math.max(1.08, yMaxRaw + ySpanRaw * 0.08)
        : effectiveSpectrumYMode === 'transmittance'
          ? Math.min(105, yMaxRaw + ySpanRaw * 0.08)
          : yMaxRaw + ySpanRaw * 0.1;

      return {
        mode: 'spectrum' as const,
        xLabel: 'Comprimento de onda, λ (nm)',
        yLabel: config.normalizeSpectrum
          ? 'Intensidade normalizada (u.a.)'
          : effectiveSpectrumYMode === 'transmittance'
            ? 'Transmitância, T (%)'
            : (activeEntry?.result.signalLabel ?? 'Absorbância, A (u.a.)'),
        autoXDomain: [xMinRaw - xPad, xMaxRaw + xPad] as [number, number],
        autoYDomain: [autoYMin, autoYMax] as [number, number],
        curves,
      };
    }

    // Modo Tauc Plot
    const curves = orderedSeries.map((entry) => {
      const xsAsc: number[] = [];
      const ysAsc: number[] = [];
      for (let i = entry.result.energyEv.length - 1; i >= 0; i -= 1) {
        xsAsc.push(entry.result.energyEv[i]);
        ysAsc.push(entry.result.taucY[i]);
      }

      allX.push(...xsAsc);
      allY.push(...ysAsc);

      const tauc = entry.result.tauc;
      const fitXs: number[] = [];
      const fitYs: number[] = [];

      if (tauc) {
        const [fMin, fMax] = tauc.fitRangeEv;
        for (let i = 0; i < xsAsc.length; i += 1) {
          if (xsAsc[i] >= fMin && xsAsc[i] <= fMax) {
            fitXs.push(xsAsc[i]);
            fitYs.push(ysAsc[i]);
          }
        }
        allX.push(tauc.bandGapEv);
        allY.push(tauc.intersectionY);
      }

      const legendText = tauc
        ? `${truncateText(entry.name, 18)} · E_g = ${formatDisplayNumber(tauc.bandGapEv, 2)} ± ${formatDisplayNumber(tauc.bandGapUncertaintyEv, 2)} eV`
        : `${truncateText(entry.name, 22)} · Tauc n/d`;

      return {
        entry,
        xs: xsAsc,
        ys: ysAsc,
        fitXs,
        fitYs,
        tauc,
        legendText,
      };
    });

    const firstTaucSeries =
      series.find((s) => s.isActive && s.result.tauc !== null) ??
      series.find((s) => s.result.tauc !== null) ??
      null;

    const xMinRaw = allX.length > 0 ? Math.min(...allX) : 1.5;
    let xMaxRaw = allX.length > 0 ? Math.max(...allX) : 5.0;
    const yMinRaw = allY.length > 0 ? Math.min(...allY, 0) : 0;
    let yMaxRaw = allY.length > 0 ? Math.max(...allY) : 1;

    if (xMaxRaw <= xMinRaw) xMaxRaw = xMinRaw + 1;
    if (yMaxRaw <= yMinRaw) yMaxRaw = yMinRaw + 1;

    const xSpanRaw = xMaxRaw - xMinRaw;
    const ySpanRaw = yMaxRaw - yMinRaw;

    return {
      mode: 'tauc' as const,
      xLabel: 'Energia do fóton, hν (eV)',
      yLabel: firstTaucSeries?.result.tauc?.yLabel ?? '(A·hν)² (eV)²',
      autoXDomain: [
        Math.max(0, xMinRaw - xSpanRaw * 0.05),
        xMaxRaw + xSpanRaw * 0.05,
      ] as [number, number],
      autoYDomain: [
        Math.min(0, yMinRaw) - ySpanRaw * 0.04,
        yMaxRaw + ySpanRaw * 0.1,
      ] as [number, number],
      curves,
    };
  }, [series, viewMode, effectiveSpectrumYMode, activeEntry, config.normalizeSpectrum]);

  const taucInsetData = useMemo(() => {
    if (viewMode !== 'spectrum' || !config.showTaucInset || !hasAnyTauc) {
      return null;
    }

    const orderedSeries = [
      ...series.filter((s) => !s.isActive),
      ...series.filter((s) => s.isActive),
    ];

    const allX: number[] = [];
    const allY: number[] = [];
    const curves = orderedSeries.map((entry) => {
      const xsAsc: number[] = [];
      const ysAsc: number[] = [];
      for (let i = entry.result.energyEv.length - 1; i >= 0; i -= 1) {
        xsAsc.push(entry.result.energyEv[i]);
        ysAsc.push(entry.result.taucY[i]);
      }
      allX.push(...xsAsc);
      allY.push(...ysAsc);
      if (entry.result.tauc) {
        allX.push(entry.result.tauc.bandGapEv);
        allY.push(entry.result.tauc.intersectionY);
      }
      return {
        entry,
        xs: xsAsc,
        ys: ysAsc,
        tauc: entry.result.tauc,
      };
    });

    if (allX.length === 0) return null;
    const xMinRaw = Math.min(...allX);
    let xMaxRaw = Math.max(...allX);
    const yMinRaw = Math.min(...allY, 0);
    let yMaxRaw = Math.max(...allY);
    if (xMaxRaw <= xMinRaw) xMaxRaw = xMinRaw + 1;
    if (yMaxRaw <= yMinRaw) yMaxRaw = yMinRaw + 1;

    const xSpanRaw = xMaxRaw - xMinRaw;
    const ySpanRaw = yMaxRaw - yMinRaw;

    const boxW = Math.round(innerWidth * 0.37);
    const boxH = Math.round(innerHeight * 0.42);
    const padLeft = 40;
    const padRight = 10;
    const padTop = 20;
    const padBottom = 22;
    const plotW = Math.max(40, boxW - padLeft - padRight);
    const plotH = Math.max(40, boxH - padTop - padBottom);

    const insetXDomain: [number, number] = [
      Math.max(0, xMinRaw - xSpanRaw * 0.05),
      xMaxRaw + xSpanRaw * 0.05,
    ];
    const insetYDomain: [number, number] = [
      Math.min(0, yMinRaw) - ySpanRaw * 0.04,
      yMaxRaw + ySpanRaw * 0.1,
    ];

    const insetXScale = scaleLinear().domain(insetXDomain).range([0, plotW]);
    const insetYScale = scaleLinear().domain(insetYDomain).range([plotH, 0]);

    return {
      boxW,
      boxH,
      padLeft,
      padTop,
      plotW,
      plotH,
      insetXScale,
      insetYScale,
      insetXSpan: insetXDomain[1] - insetXDomain[0],
      insetYSpan: insetYDomain[1] - insetYDomain[0],
      xTicks: insetXScale.ticks(4),
      yTicks: insetYScale.ticks(3),
      curves,
    };
  }, [
    viewMode,
    config.showTaucInset,
    hasAnyTauc,
    series,
    innerWidth,
    innerHeight,
  ]);

  const baseDomains = useMemo(() => {
    if (!plotData) {
      return {
        xDomain: [0, 1] as [number, number],
        yDomain: [0, 1] as [number, number],
      };
    }
    const { xMin, xMax, yMin, yMax } = config.axisLimits;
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
  }, [plotData, config.axisLimits]);

  const xScale = useMemo(
    () => scaleLinear().domain(baseDomains.xDomain).range([0, innerWidth]),
    [baseDomains.xDomain, innerWidth],
  );

  const legendItems = plotData?.curves ?? [];
  const legendFontSize = 11.5;
  const legendLineHeight = 19;
  const legendCompactSubLineH = 15;
  const maxSingleLineLegendW = innerWidth * 0.4;

  // Quebra entradas muito largas em 2 linhas compactas (nome + métrica) para evitar invasão de picos
  const formattedLegendItems = useMemo(() => {
    const rawMaxW = legendItems.reduce(
      (m, item) => Math.max(m, estimateLabelWidth(item.legendText, legendFontSize) + 44),
      0,
    );
    const shouldCompact = rawMaxW > maxSingleLineLegendW;

    return legendItems.map((item) => {
      if (shouldCompact && item.legendText.includes(' · ')) {
        const [namePart, metricPart] = item.legendText.split(' · ', 2);
        return {
          ...item,
          lines: [truncateText(namePart, 18), metricPart] as readonly string[],
        };
      }
      return {
        ...item,
        lines: [item.legendText] as readonly string[],
      };
    });
  }, [legendFontSize, legendItems, maxSingleLineLegendW]);

  const legendBoxW =
    formattedLegendItems.length > 0
      ? Math.min(
          innerWidth - 24,
          Math.max(
            156,
            ...formattedLegendItems.flatMap((item) =>
              item.lines.map(
                (line, lineIdx) =>
                  estimateLabelWidth(
                    line,
                    lineIdx === 0 ? legendFontSize : legendFontSize - 0.8,
                  ) + 44,
              ),
            ),
          ),
        )
      : 0;
  const legendBoxH =
    formattedLegendItems.reduce(
      (sum, item) =>
        sum +
        legendLineHeight +
        (item.lines.length > 1 ? legendCompactSubLineH : 0),
      0,
    ) + 14;

  // Motor compartilhado de ocupação 2D com headroom automático quando todos os cantos colidem
  const { finalDomains, yScale, legendBox, insetBox } = useMemo(() => {
    const makeYScale = (yDom: [number, number]) =>
      scaleLinear().domain(yDom).range([innerHeight, 0]);

    if (!plotData) {
      return {
        finalDomains: baseDomains,
        yScale: makeYScale(baseDomains.yDomain),
        legendBox: null,
        insetBox: null,
      };
    }

    const runLayout = (currentYScale: (v: number) => number) => {
      const grid = createOccupancyGrid(innerWidth, innerHeight, 4);

      // 1. Rasteriza todas as curvas visíveis e retas extrapoladas/baselines na grade
      if (plotData.mode === 'spectrum') {
        for (const curve of plotData.curves) {
          const pts: GridPoint[] = [];
          for (let i = 0; i < curve.xs.length; i += 1) {
            pts.push({ x: xScale(curve.xs[i]), y: currentYScale(curve.ys[i]) });
          }
          grid.markPolyline(pts, 100, 4);
          if (
            curve.peakX !== null &&
            curve.peakY !== null &&
            Number.isFinite(curve.peakX) &&
            Number.isFinite(curve.peakY)
          ) {
            grid.markPoint(xScale(curve.peakX), currentYScale(curve.peakY), 6, 140);
          }
        }
      } else {
        for (const curve of plotData.curves) {
          const pts: GridPoint[] = [];
          for (let i = 0; i < curve.xs.length; i += 1) {
            pts.push({ x: xScale(curve.xs[i]), y: currentYScale(curve.ys[i]) });
          }
          grid.markPolyline(pts, 100, 4);
          if (curve.tauc) {
            if (
              curve.tauc.baselineMode === 'makula' &&
              curve.tauc.baselineLine &&
              curve.tauc.baselineLine.length === 2
            ) {
              grid.markPolyline(
                [
                  {
                    x: xScale(curve.tauc.baselineLine[0].x),
                    y: currentYScale(curve.tauc.baselineLine[0].y),
                  },
                  {
                    x: xScale(curve.tauc.baselineLine[1].x),
                    y: currentYScale(curve.tauc.baselineLine[1].y),
                  },
                ],
                85,
                3,
              );
            }
            if (curve.tauc.extrapolationLine.length === 2) {
              grid.markPolyline(
                [
                  {
                    x: xScale(curve.tauc.extrapolationLine[0].x),
                    y: currentYScale(curve.tauc.extrapolationLine[0].y),
                  },
                  {
                    x: xScale(curve.tauc.extrapolationLine[1].x),
                    y: currentYScale(curve.tauc.extrapolationLine[1].y),
                  },
                ],
                95,
                3,
              );
              grid.markPoint(
                xScale(curve.tauc.bandGapEv),
                currentYScale(curve.tauc.intersectionY),
                6,
                140,
              );
            }
          }
        }
      }

      // 2. Posiciona o Inset Tauc primeiro (quando ativo) e marca na grade
      const placedInset = taucInsetData
        ? placeFloatingBox(
            grid,
            { width: taucInsetData.boxW, height: taucInsetData.boxH },
            { width: innerWidth, height: innerHeight },
            {
              preferredOrder: [
                'top-right',
                'bottom-right',
                'top-left',
                'bottom-left',
              ],
              margin: 10,
            },
          )
        : null;

      // 3. Posiciona a legenda adaptativamente evitando curvas, retas Tauc e inset
      let placedLegend = null;
      if (config.legendPosition !== 'hidden' && formattedLegendItems.length > 0) {
        const defaultOrder: LegendCorner[] =
          plotData.mode === 'tauc'
            ? ['top-left', 'top-right', 'bottom-right', 'bottom-left', 'top-center', 'bottom-center']
            : ['top-right', 'top-left', 'bottom-right', 'bottom-left', 'top-center', 'bottom-center'];
        const preferredOrder: LegendCorner[] = [
          config.legendPosition as LegendCorner,
          ...defaultOrder.filter((c) => c !== config.legendPosition),
        ];
        placedLegend = placeFloatingBox(
          grid,
          { width: legendBoxW, height: legendBoxH },
          { width: innerWidth, height: innerHeight },
          { preferredOrder, margin: 10 },
        );
      }

      return { placedLegend, placedInset };
    };

    let resolvedYDomain: [number, number] = baseDomains.yDomain;
    let resolvedYScale = makeYScale(resolvedYDomain);
    let { placedLegend, placedInset } = runLayout(resolvedYScale);

    // Expande o topo do domínio Y em +16% (até 2 passadas) se não houver yMax manual e a legenda ainda colidir
    if (config.axisLimits.yMax === null) {
      for (let pass = 0; pass < 2 && placedLegend?.needsHeadroom; pass += 1) {
        const span = Math.max(1e-9, resolvedYDomain[1] - resolvedYDomain[0]);
        resolvedYDomain = [resolvedYDomain[0], resolvedYDomain[0] + span * 1.16];
        resolvedYScale = makeYScale(resolvedYDomain);
        ({ placedLegend, placedInset } = runLayout(resolvedYScale));
      }
    }

    return {
      finalDomains: { xDomain: baseDomains.xDomain, yDomain: resolvedYDomain },
      yScale: resolvedYScale,
      legendBox: placedLegend,
      insetBox: placedInset,
    };
  }, [
    baseDomains,
    config.axisLimits.yMax,
    config.legendPosition,
    formattedLegendItems.length,
    innerHeight,
    innerWidth,
    legendBoxH,
    legendBoxW,
    plotData,
    taucInsetData,
    xScale,
  ]);

  const xTicks = xScale.ticks(7);
  const yTicks = yScale.ticks(6);
  const xSpan = finalDomains.xDomain[1] - finalDomains.xDomain[0];
  const ySpan = finalDomains.yDomain[1] - finalDomains.yDomain[0];

  const resolvedTitle = config.title.trim();

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Barra superior de controle e exportação */}
      <div className="border-b border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Seletor de modo: Espectro vs Tauc */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Modo de visualização UV-Vis"
              className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#111827]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'spectrum'}
                onClick={() => {
                  onChangeViewMode('spectrum');
                  resetAxisLimits();
                }}
                className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                  viewMode === 'spectrum'
                    ? 'bg-blue-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                Espectro UV-Vis
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'tauc'}
                onClick={() => {
                  onChangeViewMode('tauc');
                  resetAxisLimits();
                }}
                className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                  viewMode === 'tauc'
                    ? 'bg-blue-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                Tauc Plot (Band Gap)
              </button>
            </div>

            {viewMode === 'spectrum' && canShowTransmittance && (
              <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#111827]">
                <button
                  type="button"
                  onClick={() => setSpectrumYMode('signal')}
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                    effectiveSpectrumYMode === 'signal'
                      ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  A
                </button>
                <button
                  type="button"
                  onClick={() => setSpectrumYMode('transmittance')}
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                    effectiveSpectrumYMode === 'transmittance'
                      ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  %T
                </button>
              </div>
            )}

            {viewMode === 'spectrum' && (
              <>
                <Switch
                  checked={config.normalizeSpectrum}
                  onChange={(checked) => {
                    onChangeConfig({
                      ...config,
                      normalizeSpectrum: checked,
                      axisLimits: {
                        ...config.axisLimits,
                        yMin: null,
                        yMax: null,
                      },
                    });
                  }}
                  label="Normalizar (0–1)"
                />

                {hasAnyTauc && (
                  <Switch
                    checked={config.showTaucInset}
                    onChange={(checked) =>
                      onChangeConfig({ ...config, showTaucInset: checked })
                    }
                    label="Inset Tauc"
                  />
                )}
              </>
            )}
          </div>

          {/* Controles rápidos + exportação SVG / PNG 300 DPI */}
          <div className="flex flex-wrap items-center gap-2">
            <Switch
              checked={config.showGrid}
              onChange={(checked) =>
                onChangeConfig({ ...config, showGrid: checked })
              }
              label="Grade"
            />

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
                <span className="tabular-nums rounded-full bg-blue-600 px-1.5 py-0.2 text-xs text-white dark:bg-sky-400 dark:text-slate-950">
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
              disabled={!plotData || exportingDpi !== null}
              onClick={() => void handleExportPng(300)}
              title="Exportar figura PNG em alta resolução (300 DPI)"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{exportingDpi === 300 ? 'Gerando…' : 'PNG 300 DPI'}</span>
            </button>

            <button
              type="button"
              disabled={!plotData || exportingDpi !== null}
              onClick={() => void handleExportPng(600)}
              title="Exportar figura PNG padrão publicação (600 DPI)"
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{exportingDpi === 600 ? 'Gerando…' : 'PNG 600 DPI'}</span>
            </button>
          </div>
        </div>

        {/* Painel retrátil de publicação */}
        {drawerOpen && (
          <div className="mt-3 space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Título do gráfico (opcional)
                </span>
                <input
                  type="text"
                  value={config.title}
                  onChange={(e) =>
                    onChangeConfig({ ...config, title: e.target.value })
                  }
                  placeholder="Ex.: Espectro UV-Vis — ZnO"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Posição da legenda
                </span>
                <AppSelect
                  value={config.legendPosition}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      legendPosition: e.target.value as LegendPosition,
                    })
                  }
                  className={SELECT_CLS}
                >
                  {LEGEND_POSITIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Espessura da curva
                </span>
                <AppSelect
                  value={String(config.lineWidth)}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      lineWidth: Number(e.target.value) as LineWidthOption,
                    })
                  }
                  className={SELECT_CLS}
                >
                  {LINE_WIDTH_OPTIONS.map((opt) => (
                    <option key={opt.value} value={String(opt.value)}>
                      {opt.label}
                    </option>
                  ))}
                </AppSelect>
              </label>
            </div>

            <div className="flex flex-wrap items-end gap-2.5">
              <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-4">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    X mín ({viewMode === 'tauc' ? 'eV' : 'nm'})
                  </span>
                  <DecimalInput
                    value={config.axisLimits.xMin}
                    decimals={viewMode === 'tauc' ? 2 : 1}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('xMin', v)}
                    onClear={() => updateAxisLimit('xMin', null)}
                    className="w-full px-2.5 py-1.5"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    X máx ({viewMode === 'tauc' ? 'eV' : 'nm'})
                  </span>
                  <DecimalInput
                    value={config.axisLimits.xMax}
                    decimals={viewMode === 'tauc' ? 2 : 1}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('xMax', v)}
                    onClear={() => updateAxisLimit('xMax', null)}
                    className="w-full px-2.5 py-1.5"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Y mín
                  </span>
                  <DecimalInput
                    value={config.axisLimits.yMin}
                    decimals={2}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('yMin', v)}
                    onClear={() => updateAxisLimit('yMin', null)}
                    className="w-full px-2.5 py-1.5"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Y máx
                  </span>
                  <DecimalInput
                    value={config.axisLimits.yMax}
                    decimals={2}
                    placeholder="Auto"
                    onValueChange={(v) => updateAxisLimit('yMax', v)}
                    onClear={() => updateAxisLimit('yMax', null)}
                    className="w-full px-2.5 py-1.5"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={resetAxisLimits}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Auto
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Área da figura (folha branca preservada no dark mode) */}
      <div className="p-3 sm:p-4">
        {plotData ? (
          <>
            <div className="overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
              <svg
                ref={svgRef}
                xmlns="http://www.w3.org/2000/svg"
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                role="img"
                aria-label={
                  viewMode === 'tauc'
                    ? 'Gráfico de Tauc Plot para determinação do band gap'
                    : 'Gráfico de espectroscopia UV-Vis'
                }
                style={{
                  width: '100%',
                  height: 'auto',
                  display: 'block',
                  backgroundColor: '#ffffff',
                  fontFamily: FONT_FAMILY,
                  fontVariantNumeric: 'tabular-nums',
                  userSelect: 'none',
                }}
              >
                <defs>
                  <clipPath id={clipId}>
                    <rect x={0} y={0} width={innerWidth} height={innerHeight} />
                  </clipPath>
                  {taucInsetData && (
                    <clipPath id={insetClipId}>
                      <rect
                        x={0}
                        y={0}
                        width={taucInsetData.plotW}
                        height={taucInsetData.plotH}
                      />
                    </clipPath>
                  )}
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
                    x={margin.left}
                    y={20}
                    fill="#0f172a"
                    fontSize={14}
                    fontWeight={600}
                    style={{ fontFamily: FONT_FAMILY }}
                  />
                )}

                <g
                  transform={`translate(${margin.left}, ${margin.top})`}
                  clipPath={`url(#${clipId})`}
                >
                  {/* Grade sutil */}
                  {config.showGrid && (
                    <g>
                      {xTicks.map((tick) => {
                        const px = xScale(tick);
                        return (
                          <line
                            key={`gx-${tick}`}
                            x1={px}
                            y1={0}
                            x2={px}
                            y2={innerHeight}
                            stroke="#e2e8f0"
                            strokeWidth={1}
                          />
                        );
                      })}
                      {yTicks.map((tick) => {
                        const py = yScale(tick);
                        return (
                          <line
                            key={`gy-${tick}`}
                            x1={0}
                            y1={py}
                            x2={innerWidth}
                            y2={py}
                            stroke="#e2e8f0"
                            strokeWidth={1}
                          />
                        );
                      })}
                    </g>
                  )}

                  {/* Linha de referência y = 0 no modo Tauc */}
                  {plotData.mode === 'tauc' &&
                    finalDomains.yDomain[0] < 0 &&
                    finalDomains.yDomain[1] > 0 && (
                      <line
                        x1={0}
                        y1={yScale(0)}
                        x2={innerWidth}
                        y2={yScale(0)}
                        stroke="#94a3b8"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                      />
                    )}

                  {/* Curvas e marcadores */}
                  {plotData.mode === 'spectrum'
                    ? plotData.curves.map((curve) => {
                        const pathD = buildPolylinePath(
                          curve.xs,
                          curve.ys,
                          xScale,
                          yScale,
                        );
                        const strokeW = curve.entry.isActive
                          ? config.lineWidth
                          : Math.max(1.25, config.lineWidth * 0.85);
                        const hasPeakMarker =
                          curve.peakX !== null &&
                          curve.peakY !== null &&
                          Number.isFinite(curve.peakX) &&
                          Number.isFinite(curve.peakY);

                        return (
                          <g key={curve.entry.id}>
                            {pathD.length > 0 && (
                              <path
                                d={pathD}
                                fill="none"
                                stroke={curve.entry.color}
                                strokeWidth={strokeW}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                strokeOpacity={curve.entry.isActive ? 1 : 0.82}
                              />
                            )}
                            {hasPeakMarker && (
                              <circle
                                cx={xScale(curve.peakX!)}
                                cy={yScale(curve.peakY!)}
                                r={4.2}
                                fill={curve.entry.color}
                                stroke="#ffffff"
                                strokeWidth={1.8}
                              />
                            )}
                          </g>
                        );
                      })
                    : plotData.curves.map((curve) => {
                        const pathD = buildPolylinePath(
                          curve.xs,
                          curve.ys,
                          xScale,
                          yScale,
                        );
                        const fitHighlightPath =
                          curve.fitXs.length >= 2
                            ? buildPolylinePath(
                                curve.fitXs,
                                curve.fitYs,
                                xScale,
                                yScale,
                              )
                            : '';
                        const strokeW = curve.entry.isActive
                          ? config.lineWidth
                          : Math.max(1.25, config.lineWidth * 0.85);

                        return (
                          <g key={curve.entry.id}>
                            {fitHighlightPath.length > 0 && (
                              <path
                                d={fitHighlightPath}
                                fill="none"
                                stroke={curve.entry.color}
                                strokeWidth={strokeW + 5}
                                strokeOpacity={0.22}
                                strokeLinecap="round"
                              />
                            )}
                            {pathD.length > 0 && (
                              <path
                                d={pathD}
                                fill="none"
                                stroke={curve.entry.color}
                                strokeWidth={strokeW}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                strokeOpacity={curve.entry.isActive ? 1 : 0.82}
                              />
                            )}
                            {curve.tauc &&
                              curve.tauc.baselineMode === 'makula' &&
                              curve.tauc.baselineLine &&
                              curve.tauc.baselineLine.length === 2 && (
                                <line
                                  x1={xScale(curve.tauc.baselineLine[0].x)}
                                  y1={yScale(curve.tauc.baselineLine[0].y)}
                                  x2={xScale(curve.tauc.baselineLine[1].x)}
                                  y2={yScale(curve.tauc.baselineLine[1].y)}
                                  stroke="#64748b"
                                  strokeWidth={Math.max(1.25, strokeW * 0.75)}
                                  strokeDasharray="4 3"
                                />
                              )}
                            {curve.tauc &&
                              curve.tauc.extrapolationLine.length === 2 && (
                                <>
                                  <line
                                    x1={xScale(curve.tauc.extrapolationLine[0].x)}
                                    y1={yScale(curve.tauc.extrapolationLine[0].y)}
                                    x2={xScale(curve.tauc.extrapolationLine[1].x)}
                                    y2={yScale(curve.tauc.extrapolationLine[1].y)}
                                    stroke={curve.entry.color}
                                    strokeWidth={Math.max(1.5, strokeW * 0.9)}
                                    strokeDasharray="6 4"
                                  />
                                  <circle
                                    cx={xScale(curve.tauc.bandGapEv)}
                                    cy={yScale(curve.tauc.intersectionY)}
                                    r={4.5}
                                    fill={curve.entry.color}
                                    stroke="#ffffff"
                                    strokeWidth={2}
                                  />
                                </>
                              )}
                          </g>
                        );
                      })}
                </g>

                {/* Moldura fechada com ticks internos */}
                <g transform={`translate(${margin.left}, ${margin.top})`}>
                  <rect
                    x={0}
                    y={0}
                    width={innerWidth}
                    height={innerHeight}
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth={1.3}
                  />

                  {xTicks.map((tick) => {
                    const px = xScale(tick);
                    return (
                      <g key={`xt-${tick}`}>
                        <line
                          x1={px}
                          y1={innerHeight}
                          x2={px}
                          y2={innerHeight - TICK_LEN}
                          stroke="#0f172a"
                          strokeWidth={1}
                        />
                        <line
                          x1={px}
                          y1={0}
                          x2={px}
                          y2={TICK_LEN}
                          stroke="#0f172a"
                          strokeWidth={1}
                        />
                        <text
                          x={px}
                          y={innerHeight + 18}
                          textAnchor="middle"
                          fill="#1e293b"
                          fontSize={12}
                          style={{
                            fontFamily: FONT_FAMILY,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatTickValue(tick, xSpan)}
                        </text>
                      </g>
                    );
                  })}

                  {yTicks.map((tick) => {
                    const py = yScale(tick);
                    return (
                      <g key={`yt-${tick}`}>
                        <line
                          x1={0}
                          y1={py}
                          x2={TICK_LEN}
                          y2={py}
                          stroke="#0f172a"
                          strokeWidth={1}
                        />
                        <line
                          x1={innerWidth}
                          y1={py}
                          x2={innerWidth - TICK_LEN}
                          y2={py}
                          stroke="#0f172a"
                          strokeWidth={1}
                        />
                        <text
                          x={-8}
                          y={py + 4}
                          textAnchor="end"
                          fill="#1e293b"
                          fontSize={12}
                          style={{
                            fontFamily: FONT_FAMILY,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatTickValue(tick, ySpan)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Rótulos dos eixos */}
                  <text
                    x={innerWidth / 2}
                    y={innerHeight + 44}
                    textAnchor="middle"
                    fill="#0f172a"
                    fontSize={13}
                    fontWeight={600}
                    style={{ fontFamily: FONT_FAMILY }}
                  >
                    {plotData.xLabel}
                  </text>

                  <text
                    transform={`translate(${-52}, ${innerHeight / 2}) rotate(-90)`}
                    textAnchor="middle"
                    fill="#0f172a"
                    fontSize={13}
                    fontWeight={600}
                    style={{ fontFamily: FONT_FAMILY }}
                  >
                    {plotData.yLabel}
                  </text>

                  {/* Inset do Tauc Plot dentro do espectro UV-Vis */}
                  {taucInsetData && insetBox && (
                    <g
                      transform={`translate(${insetBox.x}, ${insetBox.y})`}
                    >
                      <rect
                        x={0}
                        y={0}
                        width={taucInsetData.boxW}
                        height={taucInsetData.boxH}
                        rx={4}
                        fill="#ffffff"
                        fillOpacity={0.97}
                        stroke="#475569"
                        strokeWidth={1}
                      />
                      <text
                        x={taucInsetData.padLeft}
                        y={14}
                        fill="#0f172a"
                        fontSize={10.5}
                        fontWeight={600}
                        style={{ fontFamily: FONT_FAMILY }}
                      >
                        Tauc Plot (hν em eV)
                      </text>

                      <g
                        transform={`translate(${taucInsetData.padLeft}, ${taucInsetData.padTop})`}
                        clipPath={`url(#${insetClipId})`}
                      >
                        {taucInsetData.curves.map((curve) => {
                          const insetPath = buildPolylinePath(
                            curve.xs,
                            curve.ys,
                            taucInsetData.insetXScale,
                            taucInsetData.insetYScale,
                          );
                          return (
                            <g key={`inset-${curve.entry.id}`}>
                              {insetPath.length > 0 && (
                                <path
                                  d={insetPath}
                                  fill="none"
                                  stroke={curve.entry.color}
                                  strokeWidth={1.5}
                                  strokeLinejoin="round"
                                />
                              )}
                              {curve.tauc &&
                                curve.tauc.baselineMode === 'makula' &&
                                curve.tauc.baselineLine &&
                                curve.tauc.baselineLine.length === 2 && (
                                  <line
                                    x1={taucInsetData.insetXScale(
                                      curve.tauc.baselineLine[0].x,
                                    )}
                                    y1={taucInsetData.insetYScale(
                                      curve.tauc.baselineLine[0].y,
                                    )}
                                    x2={taucInsetData.insetXScale(
                                      curve.tauc.baselineLine[1].x,
                                    )}
                                    y2={taucInsetData.insetYScale(
                                      curve.tauc.baselineLine[1].y,
                                    )}
                                    stroke="#64748b"
                                    strokeWidth={1}
                                    strokeDasharray="3 2"
                                  />
                                )}
                              {curve.tauc &&
                                curve.tauc.extrapolationLine.length === 2 && (
                                  <>
                                    <line
                                      x1={taucInsetData.insetXScale(
                                        curve.tauc.extrapolationLine[0].x,
                                      )}
                                      y1={taucInsetData.insetYScale(
                                        curve.tauc.extrapolationLine[0].y,
                                      )}
                                      x2={taucInsetData.insetXScale(
                                        curve.tauc.extrapolationLine[1].x,
                                      )}
                                      y2={taucInsetData.insetYScale(
                                        curve.tauc.extrapolationLine[1].y,
                                      )}
                                      stroke={curve.entry.color}
                                      strokeWidth={1.3}
                                      strokeDasharray="4 3"
                                    />
                                    <circle
                                      cx={taucInsetData.insetXScale(
                                        curve.tauc.bandGapEv,
                                      )}
                                      cy={taucInsetData.insetYScale(
                                        curve.tauc.intersectionY,
                                      )}
                                      r={3}
                                      fill={curve.entry.color}
                                      stroke="#ffffff"
                                      strokeWidth={1.2}
                                    />
                                  </>
                                )}
                            </g>
                          );
                        })}
                      </g>

                      <g
                        transform={`translate(${taucInsetData.padLeft}, ${taucInsetData.padTop})`}
                      >
                        <rect
                          x={0}
                          y={0}
                          width={taucInsetData.plotW}
                          height={taucInsetData.plotH}
                          fill="none"
                          stroke="#334155"
                          strokeWidth={1}
                        />
                        {taucInsetData.xTicks.map((t) => {
                          const px = taucInsetData.insetXScale(t);
                          return (
                            <g key={`ix-${t}`}>
                              <line
                                x1={px}
                                y1={taucInsetData.plotH}
                                x2={px}
                                y2={taucInsetData.plotH - 3}
                                stroke="#334155"
                                strokeWidth={1}
                              />
                              <text
                                x={px}
                                y={taucInsetData.plotH + 12}
                                textAnchor="middle"
                                fill="#334155"
                                fontSize={9.5}
                                style={{
                                  fontFamily: FONT_FAMILY,
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {formatTickValue(t, taucInsetData.insetXSpan)}
                              </text>
                            </g>
                          );
                        })}
                        {taucInsetData.yTicks.map((t) => {
                          const py = taucInsetData.insetYScale(t);
                          return (
                            <g key={`iy-${t}`}>
                              <line
                                x1={0}
                                y1={py}
                                x2={3}
                                y2={py}
                                stroke="#334155"
                                strokeWidth={1}
                              />
                              <text
                                x={-4}
                                y={py + 3.2}
                                textAnchor="end"
                                fill="#334155"
                                fontSize={9.5}
                                style={{
                                  fontFamily: FONT_FAMILY,
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {formatTickValue(t, taucInsetData.insetYSpan)}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    </g>
                  )}

                  {/* Legenda adaptativa fora do clipPath das curvas */}
                  {legendBox && (
                    <g
                      transform={`translate(${legendBox.x}, ${legendBox.y})`}
                    >
                      <rect
                        x={0}
                        y={0}
                        width={legendBox.width}
                        height={legendBox.height}
                        rx={4}
                        fill="#ffffff"
                        fillOpacity={0.94}
                        stroke="#cbd5e1"
                        strokeWidth={1}
                      />
                      {(() => {
                        let cursorY = 16;
                        return formattedLegendItems.map((item) => {
                          const rowY = cursorY;
                          cursorY +=
                            legendLineHeight +
                            (item.lines.length > 1 ? legendCompactSubLineH : 0);
                          return (
                            <g key={`leg-${item.entry.id}`}>
                              <line
                                x1={10}
                                y1={rowY - 4}
                                x2={26}
                                y2={rowY - 4}
                                stroke={item.entry.color}
                                strokeWidth={item.entry.isActive ? 2.5 : 2}
                              />
                              <circle
                                cx={18}
                                cy={rowY - 4}
                                r={2.8}
                                fill={item.entry.color}
                              />
                              <SciText
                                text={item.lines[0]}
                                x={34}
                                y={rowY}
                                fill="#0f172a"
                                fontSize={legendFontSize}
                                fontWeight={item.entry.isActive ? 600 : 400}
                                style={{
                                  fontFamily: FONT_FAMILY,
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              />
                              {item.lines.length > 1 && (
                                <SciText
                                  text={item.lines[1]}
                                  x={34}
                                  y={rowY + legendCompactSubLineH}
                                  fill="#475569"
                                  fontSize={legendFontSize - 0.8}
                                  fontWeight={500}
                                  style={{
                                    fontFamily: FONT_FAMILY,
                                    fontVariantNumeric: 'tabular-nums',
                                  }}
                                />
                              )}
                            </g>
                          );
                        });
                      })()}
                    </g>
                  )}
                </g>
              </svg>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300">
                Prévia fiel à exportação ({EXPORT_WIDTH_MM}×{EXPORT_HEIGHT_MM} mm)
              </span>
              <span>
                {viewMode === 'tauc' ? (
                  <>
                    Trecho sombreado indica a região linear ajustada; reta tracejada extrapola para y = 0 em E<sub>g</sub>.
                  </>
                ) : (
                  <>
                    Marcadores indicam o pico principal λ<sub>max</sub> de cada espectro visível.
                  </>
                )}
              </span>
            </div>
          </>
        ) : (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/50 dark:text-slate-300">
            Ative a visibilidade de pelo menos um espectro na barra lateral ou verifique o mapeamento de colunas.
          </div>
        )}
      </div>
    </section>
  );
});
