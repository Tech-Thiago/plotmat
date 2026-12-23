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
  type MouseEvent,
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
import type { RamanResult } from '../../modules/raman/index.ts';
import type { AxisLimits, LineWidthOption } from '../plot/types.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';
import { DECONV_COMPONENT_COLORS } from './RamanDeconvolutionPanel.tsx';

export type RamanMultiSampleMode = 'overlay' | 'stacked';

export interface RamanPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: RamanResult;
  isActive: boolean;
}

export interface RamanPlotDisplayOptions {
  multiSampleMode: RamanMultiSampleMode;
  showGrid: boolean;
  showRawCurve: boolean;
  showBaseline: boolean;
  showPeakMarkers: boolean;
  showDeconvolution?: boolean;
  showResiduals?: boolean;
  publicationMode: boolean;
  title: string;
  lineWidth: LineWidthOption;
  axisLimits: AxisLimits;
}

export const DEFAULT_RAMAN_PLOT_OPTIONS: RamanPlotDisplayOptions = {
  multiSampleMode: 'overlay',
  showGrid: true,
  showRawCurve: false,
  showBaseline: false,
  showPeakMarkers: true,
  showDeconvolution: true,
  showResiduals: true,
  publicationMode: false,
  title: '',
  lineWidth: 2,
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface RamanPlotSvgProps {
  series: readonly RamanPlotSeriesEntry[];
  options: RamanPlotDisplayOptions;
  onChangeOptions: (next: RamanPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 450;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";
const EXPORT_WIDTH_MM = 160;
const EXPORT_HEIGHT_MM = 100;
const STACKED_LABEL_MAX_CHARS = 34;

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

function buildAreaPath(
  xs: readonly number[],
  topYs: readonly number[],
  baseYs: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  yOffset = 0,
): string {
  if (xs.length < 2) return '';
  let d = '';
  for (let i = 0; i < xs.length; i += 1) {
    const px = xScale(xs[i]);
    const py = yScale(topYs[i] + baseYs[i] + yOffset);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    d += i === 0 ? `M${px.toFixed(2)},${py.toFixed(2)}` : `L${px.toFixed(2)},${py.toFixed(2)}`;
  }
  for (let i = xs.length - 1; i >= 0; i -= 1) {
    const px = xScale(xs[i]);
    const py = yScale(baseYs[i] + yOffset);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    d += `L${px.toFixed(2)},${py.toFixed(2)}`;
  }
  return d ? `${d}Z` : '';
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

function findNearestIndex(xs: readonly number[], target: number): number {
  const n = xs.length;
  if (n === 0) return -1;
  if (target <= xs[0]) return 0;
  if (target >= xs[n - 1]) return n - 1;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= target) lo = mid;
    else hi = mid;
  }
  return Math.abs(xs[lo] - target) <= Math.abs(xs[hi] - target) ? lo : hi;
}

/**
 * Gráfico SVG interativo para Espectroscopia Raman com eixo X crescente da
 * esquerda para a direita (cm⁻¹), picos apontando para cima, exibição opcional
 * de curva bruta + linha de base + curva corrigida, marcadores de picos,
 * tooltip interativo e zoom por arraste horizontal.
 */
export const RamanPlotSvg = forwardRef<SVGSVGElement, RamanPlotSvgProps>(
  function RamanPlotSvg(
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
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);
    const [dragStartX, setDragStartX] = useState<number | null>(null);
    const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);

    const isStacked =
      options.multiSampleMode === 'stacked' && series.length > 1;
    const isNormalized =
      (series.find((s) => s.isActive)?.result.resolvedParams.normalization ??
        'none') !== 'none';

    const customCount = useMemo(() => {
      let count = 0;
      if (options.title.trim().length > 0) count += 1;
      if (options.axisLimits.xMin !== null) count += 1;
      if (options.axisLimits.xMax !== null) count += 1;
      if (options.axisLimits.yMin !== null) count += 1;
      if (options.axisLimits.yMax !== null) count += 1;
      if (options.lineWidth !== DEFAULT_RAMAN_PLOT_OPTIONS.lineWidth) count += 1;
      return count;
    }, [options]);

    const hasCustomZoom =
      options.axisLimits.xMin !== null ||
      options.axisLimits.xMax !== null ||
      options.axisLimits.yMin !== null ||
      options.axisLimits.yMax !== null;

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
          (series.length > 1 ? 'espectro_raman_lote' : 'espectro_raman'),
      );
      exportSvgFile(internalSvgRef.current, {
        widthMm: EXPORT_WIDTH_MM,
        heightMm: EXPORT_HEIGHT_MM,
        fileName: `${base}_raman.svg`,
      });
    };

    const handleExportPng = async () => {
      if (!internalSvgRef.current || isExportingPng) return;
      setIsExportingPng(true);
      try {
        const base = sanitizeFileNameBase(
          activeSampleName ||
            (series.length > 1 ? 'espectro_raman_lote' : 'espectro_raman'),
        );
        await exportPngFile(internalSvgRef.current, {
          widthMm: EXPORT_WIDTH_MM,
          heightMm: EXPORT_HEIGHT_MM,
          dpi: 300,
          fileName: `${base}_raman_300dpi.png`,
        });
      } finally {
        setIsExportingPng(false);
      }
    };

    const activeSeriesEntry = series.find((s) => s.isActive) ?? series[0] ?? null;
    const activeDeconv = activeSeriesEntry?.result.deconvolution ?? null;
    const showDeconv =
      activeDeconv !== null && (options.showDeconvolution ?? true);
    const showResidualPanel =
      showDeconv && !isStacked && (options.showResiduals ?? true);

    const maxStackedChars = series.reduce(
      (m, s) => Math.max(m, truncateText(s.name, STACKED_LABEL_MAX_CHARS).length),
      8,
    );
    const stackedRightMargin = Math.min(
      240,
      Math.max(130, Math.round(maxStackedChars * 6.3 + 26)),
    );

    const RESIDUAL_GAP = 14;
    const RESIDUAL_HEIGHT = 96;
    const totalSvgHeight = showResidualPanel
      ? SVG_HEIGHT + RESIDUAL_GAP + RESIDUAL_HEIGHT
      : SVG_HEIGHT;

    const margin = {
      top: options.title.trim().length > 0 ? 32 : 20,
      right: isStacked ? stackedRightMargin : 22,
      bottom: 56,
      left: isStacked ? 54 : 74,
    };
    const innerWidth = SVG_WIDTH - margin.left - margin.right;
    const innerHeight = SVG_HEIGHT - margin.top - margin.bottom;
    const residualTop = innerHeight + RESIDUAL_GAP;

    const plotData = useMemo(() => {
      if (series.length === 0) return null;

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
        const xs = entry.result.shiftCm1;
        const processedYs = entry.result.processedIntensity;
        // Escala compatível para bruta/linha de base quando normalizado
        const factor = entry.result.normalizationFactor || 1;
        const rawYs = entry.result.rawIntensity.map((v) => v / factor);
        const baseYs = entry.result.baseline.map((v) => v / factor);

        allX.push(...xs);
        let yMin = Infinity;
        let yMax = -Infinity;
        for (let i = 0; i < processedYs.length; i += 1) {
          if (processedYs[i] < yMin) yMin = processedYs[i];
          if (processedYs[i] > yMax) yMax = processedYs[i];
          if (options.showRawCurve && entry.isActive) {
            if (rawYs[i] < yMin) yMin = rawYs[i];
            if (rawYs[i] > yMax) yMax = rawYs[i];
          }
          if (options.showBaseline && entry.isActive) {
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

        return { entry, xs, processedYs, rawYs, baseYs, yMin, yMax, span };
      });

      const maxSpan = spans.length > 0 ? Math.max(...spans) : 1;
      const stackGap = maxSpan * 0.24;

      const offsets = new Array<number>(rawCurves.length).fill(0);
      if (isStacked && rawCurves.length > 1) {
        let cursor = -mins[0];
        for (let i = 0; i < rawCurves.length; i += 1) {
          offsets[i] = i === 0 ? cursor : cursor - mins[i];
          cursor += maxs[i] - mins[i] + stackGap;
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
        return { ...c, offset };
      });

      const xMinRaw = allX.length > 0 ? Math.min(...allX) : 100;
      let xMaxRaw = allX.length > 0 ? Math.max(...allX) : 3500;
      if (xMaxRaw <= xMinRaw) xMaxRaw = xMinRaw + 100;

      if (!Number.isFinite(globalYMin) || !Number.isFinite(globalYMax)) {
        globalYMin = 0;
        globalYMax = 1;
      }
      if (globalYMax <= globalYMin) {
        globalYMax = globalYMin + 1;
      }

      const xPad = (xMaxRaw - xMinRaw) * 0.025;
      const yTotalSpan = globalYMax - globalYMin;
      const topExtraFactor = options.showPeakMarkers ? 0.17 : 0.08;
      const bottomExtraFactor = 0.05;

      const yLabel = isStacked
        ? 'Intensidade (deslocada, u.a.)'
        : isNormalized
          ? 'Intensidade Normalizada (u.a.)'
          : 'Intensidade (u.a.)';

      return {
        curves,
        xLabel: 'Deslocamento Raman (cm⁻¹)',
        yLabel,
        // Eixo X crescente da esquerda para a direita
        autoXDomain: [Math.max(0, xMinRaw - xPad), xMaxRaw + xPad] as [
          number,
          number,
        ],
        autoYDomain: [
          globalYMin - yTotalSpan * bottomExtraFactor,
          globalYMax + yTotalSpan * topExtraFactor,
        ] as [number, number],
      };
    }, [
      series,
      isStacked,
      isNormalized,
      options.showRawCurve,
      options.showBaseline,
      options.showPeakMarkers,
    ]);

    const finalDomains = useMemo(() => {
      if (!plotData) {
        return {
          xDomain: [100, 3500] as [number, number],
          yDomain: [0, 1] as [number, number],
        };
      }
      const { xMin, xMax, yMin, yMax } = options.axisLimits;
      const cxMin = xMin ?? plotData.autoXDomain[0];
      const cxMax = xMax ?? plotData.autoXDomain[1];
      const cyMin = yMin ?? plotData.autoYDomain[0];
      const cyMax = yMax ?? plotData.autoYDomain[1];

      const xLo = Math.min(cxMin, cxMax);
      const xHi = Math.max(cxMin, cxMax);

      return {
        xDomain:
          Number.isFinite(xLo) && Number.isFinite(xHi) && xHi > xLo
            ? ([xLo, xHi] as [number, number])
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

    const residualDomain = useMemo(() => {
      if (!activeDeconv || activeDeconv.residuals.length === 0) {
        return [-1, 1] as [number, number];
      }
      let maxAbs = 0;
      for (const r of activeDeconv.residuals) {
        const a = Math.abs(r);
        if (Number.isFinite(a) && a > maxAbs) maxAbs = a;
      }
      const lim = Math.max(maxAbs * 1.18, 1e-6);
      return [-lim, lim] as [number, number];
    }, [activeDeconv]);

    const residualYScale = scaleLinear()
      .domain(residualDomain)
      .range([RESIDUAL_HEIGHT, 0]);
    const residualYTicks = residualYScale.ticks(3);
    const residualYSpan = residualDomain[1] - residualDomain[0];

    const xTicks = xScale.ticks(8);
    const yTicks = yScale.ticks(6);
    const xSpan = Math.abs(finalDomains.xDomain[1] - finalDomains.xDomain[0]);
    const ySpan = finalDomains.yDomain[1] - finalDomains.yDomain[0];

    const activeCurveItem =
      plotData?.curves.find((c) => c.entry.isActive) ??
      plotData?.curves[0] ??
      null;

    // Motor compartilhado de ocupação 2D: todas as curvas, legenda e rótulos de picos sem colisões
    const plotLayout = useMemo(() => {
      if (!plotData) {
        return {
          legendItems: [] as Array<{
            key: string;
            color: string;
            label: string;
            dashed?: boolean;
          }>,
          legendBox: null,
          peakPoints: [] as Array<{
            id: string;
            px: number;
            pyApex: number;
            isRatioPeak: boolean;
          }>,
          smartLabels: [],
          ratioIds: new Set<string>(),
        };
      }

      const grid = createOccupancyGrid(innerWidth, innerHeight, 4);

      const markCurve = (
        xs: readonly number[],
        ys: readonly number[],
        offset: number,
        weight = 100,
        radius = 4,
      ) => {
        const pts: GridPoint[] = [];
        for (let i = 0; i < xs.length; i += 1) {
          pts.push({ x: xScale(xs[i]), y: yScale(ys[i] + offset) });
        }
        grid.markPolyline(pts, weight, radius);
      };

      // 1. Rasteriza TODAS as curvas visíveis (lote completo) + bruta/base/deconvolução
      for (const curve of plotData.curves) {
        markCurve(curve.xs, curve.processedYs, curve.offset, 100, 4);
      }
      if (options.showRawCurve && activeCurveItem) {
        markCurve(activeCurveItem.xs, activeCurveItem.rawYs, activeCurveItem.offset, 80, 3);
      }
      if (options.showBaseline && activeCurveItem) {
        markCurve(activeCurveItem.xs, activeCurveItem.baseYs, activeCurveItem.offset, 75, 2);
      }
      if (showDeconv && activeDeconv && activeCurveItem) {
        markCurve(
          activeDeconv.shiftCm1,
          activeDeconv.fittedEnvelope,
          activeCurveItem.offset,
          95,
          3,
        );
      }

      // 2. Monta legenda e posiciona via placeFloatingBox antes dos rótulos
      const showLegend =
        !isStacked &&
        (plotData.curves.length > 1 ||
          options.showRawCurve ||
          options.showBaseline);

      const legendItems: Array<{
        key: string;
        color: string;
        label: string;
        dashed?: boolean;
      }> = [];
      if (showLegend) {
        for (const c of plotData.curves) {
          legendItems.push({
            key: c.entry.id,
            color: c.entry.color,
            label: truncateText(c.entry.name, 22),
          });
        }
        if (options.showRawCurve) {
          legendItems.push({
            key: 'raw',
            color: '#94A3B8',
            label: 'Curva bruta',
          });
        }
        if (options.showBaseline) {
          legendItems.push({
            key: 'base',
            color: '#F59E0B',
            label: 'Linha de base',
            dashed: true,
          });
        }
      }

      const legendW =
        legendItems.length > 0
          ? Math.min(
              innerWidth - 20,
              Math.max(
                148,
                ...legendItems.map(
                  (it) => estimateLabelWidth(it.label, 9.5) + 34,
                ),
              ),
            )
          : 0;
      const legendH = legendItems.length > 0 ? 14 + legendItems.length * 15 : 0;

      const legendBox =
        legendItems.length > 0
          ? placeFloatingBox(
              grid,
              { width: legendW, height: legendH },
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

      // 3. Posiciona todos os rótulos de picos em uma única chamada a placeSmartLabels
      const peakPoints: Array<{
        id: string;
        px: number;
        pyApex: number;
        isRatioPeak: boolean;
      }> = [];
      const labelInputs: SmartLabelInput[] = [];
      const ratioIds = new Set<string>();

      if (options.showPeakMarkers && activeCurveItem) {
        const { entry, offset } = activeCurveItem;
        const peaksByIntensity = [...entry.result.peaks].sort(
          (a, b) => b.intensity - a.intensity,
        );
        const maxInt = peaksByIntensity[0]?.intensity || 1;
        const ratioP1Idx = entry.result.peakRatio?.peak1?.index ?? -1;
        const ratioP2Idx = entry.result.peakRatio?.peak2?.index ?? -1;

        for (const peak of peaksByIntensity) {
          if (peakPoints.length >= 14) break;
          const px = xScale(peak.shiftCm1);
          const pyApex = yScale(peak.intensity + offset);
          if (
            !Number.isFinite(px) ||
            !Number.isFinite(pyApex) ||
            px < 4 ||
            px > innerWidth - 4 ||
            pyApex < 4 ||
            pyApex > innerHeight - 4
          ) {
            continue;
          }
          const id = `pk-${peak.index}`;
          const isRatioPeak = peak.index === ratioP1Idx || peak.index === ratioP2Idx;
          if (isRatioPeak) ratioIds.add(id);
          peakPoints.push({ id, px, pyApex, isRatioPeak });
          grid.markPoint(px, pyApex, 4.5, 130);
          labelInputs.push({
            id,
            text: `${Math.round(peak.shiftCm1)}`,
            anchorX: px,
            anchorY: pyApex,
            priority: (isRatioPeak ? 100 : 20) + (peak.intensity / maxInt) * 60,
            fontSize: 10,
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

      return { legendItems, legendBox, peakPoints, smartLabels, ratioIds };
    }, [
      activeCurveItem,
      activeDeconv,
      innerHeight,
      innerWidth,
      isStacked,
      options.showBaseline,
      options.showPeakMarkers,
      options.showRawCurve,
      plotData,
      showDeconv,
      xScale,
      yScale,
    ]);

    // Conversão de evento de mouse para coordenada local dentro do inner plot
    const getSvgLocalX = (e: MouseEvent<SVGRectElement>): number | null => {
      const svg = internalSvgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return null;
      const svgX = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
      return Math.max(0, Math.min(innerWidth, svgX - margin.left));
    };

    const handleMouseMove = (e: MouseEvent<SVGRectElement>) => {
      const localX = getSvgLocalX(e);
      if (localX === null) return;
      if (dragStartX !== null) {
        setDragCurrentX(localX);
      }
      if (activeCurveItem) {
        const dataX = xScale.invert(localX);
        const idx = findNearestIndex(activeCurveItem.xs, dataX);
        setHoverIdx(idx >= 0 ? idx : null);
      }
    };

    const handleMouseDown = (e: MouseEvent<SVGRectElement>) => {
      if (e.button !== 0) return;
      const localX = getSvgLocalX(e);
      if (localX === null) return;
      setDragStartX(localX);
      setDragCurrentX(localX);
    };

    const handleMouseUp = () => {
      if (dragStartX !== null && dragCurrentX !== null) {
        const dxPx = Math.abs(dragCurrentX - dragStartX);
        if (dxPx >= 12) {
          const x1 = xScale.invert(Math.min(dragStartX, dragCurrentX));
          const x2 = xScale.invert(Math.max(dragStartX, dragCurrentX));
          if (Number.isFinite(x1) && Number.isFinite(x2) && x2 - x1 > 5) {
            onChangeOptions({
              ...options,
              axisLimits: {
                ...options.axisLimits,
                xMin: Math.round(x1 * 10) / 10,
                xMax: Math.round(x2 * 10) / 10,
              },
            });
          }
        }
      }
      setDragStartX(null);
      setDragCurrentX(null);
    };

    const hoverData =
      hoverIdx !== null && activeCurveItem && hoverIdx < activeCurveItem.xs.length
        ? {
            x: activeCurveItem.xs[hoverIdx],
            yProc: activeCurveItem.processedYs[hoverIdx],
            yRaw: activeCurveItem.rawYs[hoverIdx],
            yBase: activeCurveItem.baseYs[hoverIdx],
            px: xScale(activeCurveItem.xs[hoverIdx]),
            py: yScale(
              activeCurveItem.processedYs[hoverIdx] + activeCurveItem.offset,
            ),
          }
        : null;

    const strokeAxis = '#1E293B';
    const strokeGrid = '#E2E8F0';
    const textMuted = '#475569';

    return (
      <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra de ferramentas do gráfico */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-[#1A2234]/50">
          <div className="flex flex-wrap items-center gap-3">
            {series.length > 1 && (
              <div className="inline-flex overflow-hidden rounded-md border border-slate-200 bg-white text-xs font-medium dark:border-slate-700 dark:bg-[#111827]">
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({ ...options, multiSampleMode: 'overlay' })
                  }
                  className={`px-2.5 py-1 transition-colors ${
                    options.multiSampleMode === 'overlay'
                      ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  Sobreposto
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({ ...options, multiSampleMode: 'stacked' })
                  }
                  className={`px-2.5 py-1 transition-colors ${
                    options.multiSampleMode === 'stacked'
                      ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  Empilhado
                </button>
              </div>
            )}

            <Switch
              checked={options.showRawCurve}
              onChange={(checked) =>
                onChangeOptions({ ...options, showRawCurve: checked })
              }
              label="Curva bruta"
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
              label="Picos"
            />
            <Switch
              checked={options.showGrid}
              onChange={(checked) =>
                onChangeOptions({ ...options, showGrid: checked })
              }
              label="Grade"
            />
            {activeDeconv && (
              <>
                <Switch
                  checked={options.showDeconvolution ?? true}
                  onChange={(checked) =>
                    onChangeOptions({ ...options, showDeconvolution: checked })
                  }
                  label="Deconvolução"
                />
                {!isStacked && (
                  <Switch
                    checked={options.showResiduals ?? true}
                    onChange={(checked) =>
                      onChangeOptions({ ...options, showResiduals: checked })
                    }
                    label="Resíduos"
                  />
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {hasCustomZoom && (
              <button
                type="button"
                onClick={resetAxisLimits}
                title="Resetar zoom e limites dos eixos"
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Resetar zoom
              </button>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Eixos &amp; Estilo
              {customCount > 0 && (
                <span className="ml-0.5 rounded-full bg-blue-100 px-1.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-900/60 dark:text-sky-300">
                  {customCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportSvg}
              title="Exportar figura vetorial SVG"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              SVG
            </button>

            <button
              type="button"
              disabled={isExportingPng}
              onClick={() => void handleExportPng()}
              title="Exportar figura PNG 300 DPI"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              PNG
            </button>
          </div>
        </div>

        {/* Gaveta de ajustes finos */}
        {drawerOpen && (
          <div className="grid grid-cols-1 gap-3 border-b border-slate-200/80 bg-slate-50/40 p-3 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-[#0F172A]/60">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Título da figura
              </span>
              <input
                type="text"
                value={options.title}
                onChange={(e) =>
                  onChangeOptions({ ...options, title: e.target.value })
                }
                placeholder="Ex.: Espectro Raman — Amostra"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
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
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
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
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Eixos automáticos
              </button>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                X mín (cm⁻¹)
              </span>
              <DecimalInput
                value={options.axisLimits.xMin}
                decimals={0}
                placeholder="Auto"
                onValueChange={(v) => updateAxisLimit('xMin', v)}
                onClear={() => updateAxisLimit('xMin', null)}
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                X máx (cm⁻¹)
              </span>
              <DecimalInput
                value={options.axisLimits.xMax}
                decimals={0}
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
        )}

        {/* Área do Gráfico SVG (folha branca preservada no dark mode) */}
        <div className="p-3 sm:p-4">
          {plotData ? (
            <>
              <div className="relative overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
                <svg
                  ref={internalSvgRef}
                  viewBox={`0 0 ${SVG_WIDTH} ${totalSvgHeight}`}
                  className="h-auto w-full select-none"
                  role="img"
                  aria-label="Gráfico de Espectroscopia Raman"
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  <defs>
                    <clipPath id={clipId}>
                      <rect x={0} y={0} width={innerWidth} height={innerHeight} />
                    </clipPath>
                    <clipPath id={`${clipId}-res`}>
                      <rect x={0} y={0} width={innerWidth} height={RESIDUAL_HEIGHT} />
                    </clipPath>
                  </defs>

                  <rect
                    data-export-bg="true"
                    x={0}
                    y={0}
                    width={SVG_WIDTH}
                    height={totalSvgHeight}
                    fill="#FFFFFF"
                  />

                  {options.title.trim().length > 0 && (
                    <SciText
                      text={options.title.trim()}
                      x={SVG_WIDTH / 2}
                      y={20}
                      textAnchor="middle"
                      fontSize={13}
                      fontWeight={600}
                      fill="#0F172A"
                    />
                  )}

                  <g transform={`translate(${margin.left}, ${margin.top})`}>
                    {/* Grade */}
                    {options.showGrid && (
                      <g>
                        {xTicks.map((t) => (
                          <line
                            key={`gx-${t}`}
                            x1={xScale(t)}
                            x2={xScale(t)}
                            y1={0}
                            y2={innerHeight}
                            stroke={strokeGrid}
                            strokeWidth={1}
                            strokeDasharray="3,3"
                          />
                        ))}
                        {!isStacked &&
                          yTicks.map((t) => (
                            <line
                              key={`gy-${t}`}
                              x1={0}
                              x2={innerWidth}
                              y1={yScale(t)}
                              y2={yScale(t)}
                              stroke={strokeGrid}
                              strokeWidth={1}
                              strokeDasharray="3,3"
                            />
                          ))}
                      </g>
                    )}

                    {/* Curvas dentro do clip */}
                    <g clipPath={`url(#${clipId})`}>
                      {/* Curva bruta (amostra ativa, se habilitada) */}
                      {options.showRawCurve && activeCurveItem && (
                        <path
                          d={buildPolylinePath(
                            activeCurveItem.xs,
                            activeCurveItem.rawYs,
                            xScale,
                            yScale,
                            activeCurveItem.offset,
                          )}
                          fill="none"
                          stroke="#94A3B8"
                          strokeWidth={1.3}
                          strokeOpacity={0.75}
                        />
                      )}

                      {/* Linha de base (amostra ativa, se habilitada) */}
                      {options.showBaseline && activeCurveItem && (
                        <path
                          d={buildPolylinePath(
                            activeCurveItem.xs,
                            activeCurveItem.baseYs,
                            xScale,
                            yScale,
                            activeCurveItem.offset,
                          )}
                          fill="none"
                          stroke="#F59E0B"
                          strokeWidth={1.5}
                          strokeDasharray="5,4"
                        />
                      )}

                      {/* Curvas processadas (corrigidas / normalizadas) */}
                      {plotData.curves.map((curve) => (
                        <path
                          key={curve.entry.id}
                          d={buildPolylinePath(
                            curve.xs,
                            curve.processedYs,
                            xScale,
                            yScale,
                            curve.offset,
                          )}
                          fill="none"
                          stroke={curve.entry.color}
                          strokeWidth={
                            curve.entry.isActive
                              ? options.lineWidth
                              : Math.max(1.2, options.lineWidth - 0.5)
                          }
                          strokeOpacity={
                            isStacked || curve.entry.isActive ? 1 : 0.65
                          }
                          strokeLinejoin="round"
                        />
                      ))}

                      {/* Curvas individuais e envelope da deconvolução multi-pico */}
                      {showDeconv && activeDeconv && activeCurveItem && (
                        <g>
                          {activeDeconv.components.map((comp, idx) => {
                            const compColor =
                              DECONV_COMPONENT_COLORS[
                                idx % DECONV_COMPONENT_COLORS.length
                              ];
                            const compCurveWithBase = comp.curve.map(
                              (v, i) => v + (activeDeconv.localBaselineCurve[i] ?? 0),
                            );
                            return (
                              <g key={`deconv-comp-${comp.id}`}>
                                <path
                                  d={buildAreaPath(
                                    activeDeconv.shiftCm1,
                                    comp.curve,
                                    activeDeconv.localBaselineCurve,
                                    xScale,
                                    yScale,
                                    activeCurveItem.offset,
                                  )}
                                  fill={compColor}
                                  fillOpacity={0.16}
                                  stroke="none"
                                />
                                <path
                                  d={buildPolylinePath(
                                    activeDeconv.shiftCm1,
                                    compCurveWithBase,
                                    xScale,
                                    yScale,
                                    activeCurveItem.offset,
                                  )}
                                  fill="none"
                                  stroke={compColor}
                                  strokeWidth={1.35}
                                  strokeOpacity={0.9}
                                />
                              </g>
                            );
                          })}
                          {/* Curva envelope (soma ajustada) */}
                          <path
                            d={buildPolylinePath(
                              activeDeconv.shiftCm1,
                              activeDeconv.fittedEnvelope,
                              xScale,
                              yScale,
                              activeCurveItem.offset,
                            )}
                            fill="none"
                            stroke="#DC2626"
                            strokeWidth={1.9}
                            strokeDasharray="6,3"
                          />
                        </g>
                      )}

                      {/* Marcadores de ponto dos picos detectados (dentro do clip) */}
                      {plotLayout.peakPoints.map((m) => (
                        <circle
                          key={`pkpt-${m.id}`}
                          cx={m.px}
                          cy={m.pyApex}
                          r={m.isRatioPeak ? 3.5 : 2.8}
                          fill={m.isRatioPeak ? '#0D9488' : '#2563EB'}
                          stroke="#FFFFFF"
                          strokeWidth={1}
                        />
                      ))}

                      {/* Seleção de zoom por arraste */}
                      {dragStartX !== null && dragCurrentX !== null && (
                        <rect
                          x={Math.min(dragStartX, dragCurrentX)}
                          y={0}
                          width={Math.abs(dragCurrentX - dragStartX)}
                          height={innerHeight}
                          fill="#2563EB"
                          fillOpacity={0.12}
                          stroke="#2563EB"
                          strokeWidth={1}
                          strokeDasharray="3,2"
                        />
                      )}

                      {/* Crosshair de hover */}
                      {hoverData &&
                        hoverData.px >= 0 &&
                        hoverData.px <= innerWidth && (
                          <g pointerEvents="none">
                            <line
                              x1={hoverData.px}
                              x2={hoverData.px}
                              y1={0}
                              y2={innerHeight}
                              stroke="#64748B"
                              strokeWidth={1}
                              strokeDasharray="3,3"
                            />
                            <circle
                              cx={hoverData.px}
                              cy={hoverData.py}
                              r={4}
                              fill={activeCurveItem?.entry.color ?? '#2563EB'}
                              stroke="#FFFFFF"
                              strokeWidth={1.5}
                            />
                          </g>
                        )}
                    </g>

                    {/* Moldura dos eixos */}
                    <rect
                      x={0}
                      y={0}
                      width={innerWidth}
                      height={innerHeight}
                      fill="none"
                      stroke={strokeAxis}
                      strokeWidth={1.25}
                    />

                    {/* Ticks do eixo X (no gráfico principal apenas quando sem painel de resíduos) */}
                    {!showResidualPanel &&
                      xTicks.map((t) => {
                        const px = xScale(t);
                        return (
                          <g key={`xt-${t}`} transform={`translate(${px}, ${innerHeight})`}>
                            <line y1={0} y2={5} stroke={strokeAxis} strokeWidth={1.1} />
                            <text
                              y={18}
                              textAnchor="middle"
                              fontSize={10.5}
                              fill={textMuted}
                            >
                              {formatTickValue(t, xSpan)}
                            </text>
                          </g>
                        );
                      })}

                    {/* Subgráfico de resíduos (y_exp - y_fit) alinhado ao mesmo eixo X */}
                    {showResidualPanel && activeDeconv && (
                      <g transform={`translate(0, ${residualTop})`}>
                        {/* Grade vertical alinhada */}
                        {options.showGrid &&
                          xTicks.map((t) => (
                            <line
                              key={`rgx-${t}`}
                              x1={xScale(t)}
                              x2={xScale(t)}
                              y1={0}
                              y2={RESIDUAL_HEIGHT}
                              stroke={strokeGrid}
                              strokeWidth={1}
                              strokeDasharray="3,3"
                            />
                          ))}

                        {/* Linha de referência em zero */}
                        <line
                          x1={0}
                          x2={innerWidth}
                          y1={residualYScale(0)}
                          y2={residualYScale(0)}
                          stroke="#94A3B8"
                          strokeWidth={1}
                          strokeDasharray="4,3"
                        />

                        {/* Curva de resíduos */}
                        <g clipPath={`url(#${clipId}-res)`}>
                          <path
                            d={buildPolylinePath(
                              activeDeconv.shiftCm1,
                              activeDeconv.residuals,
                              xScale,
                              residualYScale,
                            )}
                            fill="none"
                            stroke="#0F766E"
                            strokeWidth={1.3}
                          />
                          {hoverData &&
                            hoverData.px >= 0 &&
                            hoverData.px <= innerWidth && (
                              <line
                                x1={hoverData.px}
                                x2={hoverData.px}
                                y1={0}
                                y2={RESIDUAL_HEIGHT}
                                stroke="#64748B"
                                strokeWidth={1}
                                strokeDasharray="3,3"
                              />
                            )}
                        </g>

                        {/* Moldura do subgráfico de resíduos */}
                        <rect
                          x={0}
                          y={0}
                          width={innerWidth}
                          height={RESIDUAL_HEIGHT}
                          fill="none"
                          stroke={strokeAxis}
                          strokeWidth={1.15}
                        />

                        {/* Ticks Y dos resíduos */}
                        {residualYTicks.map((t) => {
                          const py = residualYScale(t);
                          return (
                            <g key={`ryt-${t}`} transform={`translate(0, ${py})`}>
                              <line x1={-4} x2={0} stroke={strokeAxis} strokeWidth={1} />
                              <text
                                x={-8}
                                y={3.5}
                                textAnchor="end"
                                fontSize={9.5}
                                fill={textMuted}
                              >
                                {formatTickValue(t, residualYSpan)}
                              </text>
                            </g>
                          );
                        })}

                        {/* Rótulo Y dos resíduos */}
                        <text
                          transform={`translate(-54, ${RESIDUAL_HEIGHT / 2}) rotate(-90)`}
                          textAnchor="middle"
                          fontSize={10.5}
                          fontWeight={600}
                          fill="#0F172A"
                        >
                          Resíduo
                        </text>

                        {/* Ticks X alinhados no rodapé dos resíduos */}
                        {xTicks.map((t) => {
                          const px = xScale(t);
                          return (
                            <g
                              key={`rxt-${t}`}
                              transform={`translate(${px}, ${RESIDUAL_HEIGHT})`}
                            >
                              <line y1={0} y2={5} stroke={strokeAxis} strokeWidth={1.1} />
                              <text
                                y={18}
                                textAnchor="middle"
                                fontSize={10.5}
                                fill={textMuted}
                              >
                                {formatTickValue(t, xSpan)}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    )}

                    {/* Ticks do eixo Y */}
                    {!isStacked &&
                      yTicks.map((t) => {
                        const py = yScale(t);
                        return (
                          <g key={`yt-${t}`} transform={`translate(0, ${py})`}>
                            <line x1={-5} x2={0} stroke={strokeAxis} strokeWidth={1.1} />
                            <text
                              x={-9}
                              y={3.5}
                              textAnchor="end"
                              fontSize={10.5}
                              fill={textMuted}
                            >
                              {formatTickValue(t, ySpan)}
                            </text>
                          </g>
                        );
                      })}

                    {/* Rótulo eixo X */}
                    <text
                      x={innerWidth / 2}
                      y={
                        showResidualPanel
                          ? residualTop + RESIDUAL_HEIGHT + 42
                          : innerHeight + 42
                      }
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={600}
                      fill="#0F172A"
                    >
                      {plotData.xLabel}
                    </text>

                    {/* Rótulo eixo Y */}
                    <text
                      transform={`translate(${isStacked ? -34 : -54}, ${innerHeight / 2}) rotate(-90)`}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={600}
                      fill="#0F172A"
                    >
                      {plotData.yLabel}
                    </text>

                    {/* Rótulos laterais em modo empilhado */}
                    {isStacked &&
                      plotData.curves.map((c) => {
                        const lastY =
                          c.processedYs[c.processedYs.length - 1] ?? 0;
                        const py = Math.max(
                          12,
                          Math.min(innerHeight - 8, yScale(lastY + c.offset)),
                        );
                        return (
                          <text
                            key={`lbl-${c.entry.id}`}
                            x={innerWidth + 10}
                            y={py}
                            fontSize={10.5}
                            fontWeight={c.entry.isActive ? 700 : 500}
                            fill={c.entry.color}
                          >
                            {truncateText(c.entry.name, STACKED_LABEL_MAX_CHARS)}
                          </text>
                        );
                      })}

                    {/* Camada de rótulos de picos fora do clipPath das curvas */}
                    {plotLayout.smartLabels.length > 0 && (
                      <g>
                        {plotLayout.smartLabels.map((lbl) => {
                          const isRatio = plotLayout.ratioIds.has(lbl.id);
                          const color = isRatio ? '#0F766E' : '#1E293B';
                          return (
                            <g key={`pklbl-${lbl.id}`}>
                              {lbl.leaderLine && (
                                <line
                                  x1={lbl.leaderLine.x1}
                                  y1={lbl.leaderLine.y1}
                                  x2={lbl.leaderLine.x2}
                                  y2={lbl.leaderLine.y2}
                                  stroke={isRatio ? '#0D9488' : '#64748B'}
                                  strokeWidth={0.9}
                                  strokeDasharray="2,2"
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
                                fontSize={10}
                                fontWeight={isRatio ? 700 : 600}
                                fill={color}
                              />
                            </g>
                          );
                        })}
                      </g>
                    )}

                    {/* Legenda adaptativa fora do clipPath */}
                    {plotLayout.legendBox && plotLayout.legendItems.length > 0 && (
                      <g
                        transform={`translate(${plotLayout.legendBox.x}, ${plotLayout.legendBox.y})`}
                      >
                        <rect
                          x={0}
                          y={0}
                          width={plotLayout.legendBox.width}
                          height={plotLayout.legendBox.height}
                          rx={4}
                          fill="#FFFFFF"
                          fillOpacity={0.92}
                          stroke="#CBD5E1"
                          strokeWidth={1}
                        />
                        {plotLayout.legendItems.map((item, idx) => {
                          const yPos = 15 + idx * 15;
                          return (
                            <g key={item.key} transform={`translate(8, ${yPos})`}>
                              <line
                                x1={0}
                                x2={16}
                                y1={-3}
                                y2={-3}
                                stroke={item.color}
                                strokeWidth={2}
                                strokeDasharray={item.dashed ? '4,3' : undefined}
                              />
                              <SciText
                                text={item.label}
                                x={22}
                                y={0}
                                fontSize={9.5}
                                fill="#334155"
                              />
                            </g>
                          );
                        })}
                      </g>
                    )}

                    {/* Camada transparente de interação (hover + zoom) */}
                    <rect
                      x={0}
                      y={0}
                      width={innerWidth}
                      height={innerHeight}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseMove={handleMouseMove}
                      onMouseDown={handleMouseDown}
                      onMouseUp={handleMouseUp}
                      onMouseLeave={() => {
                        setHoverIdx(null);
                        setDragStartX(null);
                        setDragCurrentX(null);
                      }}
                    />
                  </g>
                </svg>

                {/* Botão flutuante claro de Resetar zoom quando o usuário deu zoom por arraste */}
                {hasCustomZoom && (
                  <button
                    type="button"
                    onClick={resetAxisLimits}
                    className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50/95 px-2.5 py-1 text-xs font-semibold text-amber-900 shadow-sm backdrop-blur-xs transition-colors hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Resetar zoom
                  </button>
                )}

                {/* Tooltip flutuante */}
                {hoverData && (
                  <div className="pointer-events-none absolute top-3 left-3 rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] text-slate-700 shadow-sm backdrop-blur-xs">
                    <div className="font-semibold text-slate-900 tabular-nums">
                      Δν̃ = {hoverData.x.toFixed(1).replace('.', ',')} cm⁻¹
                    </div>
                    <div className="tabular-nums">
                      Corrigida:{' '}
                      <span className="font-medium text-blue-700">
                        {hoverData.yProc
                          .toFixed(isNormalized ? 4 : 1)
                          .replace('.', ',')}
                      </span>
                    </div>
                    {(options.showRawCurve || options.showBaseline) && (
                      <div className="tabular-nums text-slate-500">
                        Bruta:{' '}
                        {hoverData.yRaw
                          .toFixed(isNormalized ? 4 : 1)
                          .replace('.', ',')}{' '}
                        · Base:{' '}
                        {hoverData.yBase
                          .toFixed(isNormalized ? 4 : 1)
                          .replace('.', ',')}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300">
                  Eixo X crescente (cm⁻¹) · Picos para cima
                </span>
                <span>
                  Arraste horizontalmente sobre o gráfico para dar zoom na região
                  desejada.
                </span>
              </div>
            </>
          ) : (
            <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/50 dark:text-slate-300">
              Nenhuma curva visível no momento. Ative pelo menos uma amostra na
              barra lateral.
            </div>
          )}
        </div>
      </section>
    );
  },
);
