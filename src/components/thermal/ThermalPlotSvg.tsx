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
import type { ThermalMode, ThermalResult } from '../../modules/thermal/index.ts';
import type { AxisLimits, LineWidthOption } from '../plot/types.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export type ThermalMultiSampleMode = 'overlay' | 'stacked';

export interface ThermalPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: ThermalResult;
  isActive: boolean;
}

export interface ThermalPlotDisplayOptions {
  multiSampleMode: ThermalMultiSampleMode;
  showGrid: boolean;
  showDtg: boolean;
  showStepMarkers: boolean;
  showDscAreas: boolean;
  showEventMarkers: boolean;
  publicationMode: boolean;
  title: string;
  lineWidth: LineWidthOption;
  axisLimits: AxisLimits;
}

export const DEFAULT_THERMAL_PLOT_OPTIONS: ThermalPlotDisplayOptions = {
  multiSampleMode: 'overlay',
  showGrid: true,
  showDtg: true,
  showStepMarkers: true,
  showDscAreas: true,
  showEventMarkers: true,
  publicationMode: false,
  title: '',
  lineWidth: 2,
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface ThermalPlotSvgProps {
  mode: ThermalMode;
  series: readonly ThermalPlotSeriesEntry[];
  options: ThermalPlotDisplayOptions;
  onChangeOptions: (next: ThermalPlotDisplayOptions) => void;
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

function interpolateYAt(
  xs: readonly number[],
  ys: readonly number[],
  targetX: number,
): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (targetX <= xs[0]) return ys[0];
  if (targetX >= xs[n - 1]) return ys[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= targetX) lo = mid;
    else hi = mid;
  }
  const dx = xs[hi] - xs[lo];
  if (dx <= 1e-12) return ys[lo];
  const t = (targetX - xs[lo]) / dx;
  return ys[lo] + t * (ys[hi] - ys[lo]);
}

function buildDscPeakAreaPath(
  xs: readonly number[],
  ys: readonly number[],
  tStartC: number,
  yStart: number,
  tEndC: number,
  yEnd: number,
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  yOffset = 0,
): string {
  const pts: Array<[number, number]> = [[tStartC, yStart]];
  for (let i = 0; i < xs.length; i += 1) {
    if (xs[i] > tStartC && xs[i] < tEndC) {
      pts.push([xs[i], ys[i]]);
    }
  }
  pts.push([tEndC, yEnd]);
  if (pts.length < 2) return '';

  let d = '';
  for (let i = 0; i < pts.length; i += 1) {
    const px = xScale(pts[i][0]);
    const py = yScale(pts[i][1] + yOffset);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    d +=
      i === 0
        ? `M${px.toFixed(2)},${py.toFixed(2)}`
        : `L${px.toFixed(2)},${py.toFixed(2)}`;
  }
  d += 'Z';
  return d;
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
 * Gráfico SVG científico de publicação para Análise Térmica (TGA / DTG e DSC),
 * com eixo Y direito opcional para DTG, sombreamento de áreas de entalpia ΔH no DSC,
 * marcadores anticolisão de etapas e eventos térmicos, e modo Empilhado (Offset).
 */
export const ThermalPlotSvg = forwardRef<SVGSVGElement, ThermalPlotSvgProps>(
  function ThermalPlotSvg(
    { mode, series, options, onChangeOptions, activeSampleName },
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
    const showDtgRightAxis =
      mode === 'tga' &&
      options.showDtg &&
      !isStacked &&
      Boolean(activeEntry?.result.tga);

    const customCount = useMemo(() => {
      let count = 0;
      if (options.title.trim().length > 0) count += 1;
      if (options.axisLimits.xMin !== null) count += 1;
      if (options.axisLimits.xMax !== null) count += 1;
      if (options.axisLimits.yMin !== null) count += 1;
      if (options.axisLimits.yMax !== null) count += 1;
      if (options.lineWidth !== DEFAULT_THERMAL_PLOT_OPTIONS.lineWidth)
        count += 1;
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
          (series.length > 1 ? `analise_${mode}_lote` : `analise_${mode}`),
      );
      exportSvgFile(internalSvgRef.current, {
        widthMm: EXPORT_WIDTH_MM,
        heightMm: EXPORT_HEIGHT_MM,
        fileName: `${base}_${mode}.svg`,
      });
    };

    const handleExportPng = async () => {
      if (!internalSvgRef.current || isExportingPng) return;
      setIsExportingPng(true);
      try {
        const base = sanitizeFileNameBase(
          activeSampleName ||
            (series.length > 1 ? `analise_${mode}_lote` : `analise_${mode}`),
        );
        await exportPngFile(internalSvgRef.current, {
          widthMm: EXPORT_WIDTH_MM,
          heightMm: EXPORT_HEIGHT_MM,
          dpi: 300,
          fileName: `${base}_${mode}_300dpi.png`,
        });
      } finally {
        setIsExportingPng(false);
      }
    };

    const maxStackedChars = series.reduce(
      (m, s) =>
        Math.max(m, truncateText(s.name, STACKED_LABEL_MAX_CHARS).length),
      8,
    );
    const stackedRightMargin = Math.min(
      240,
      Math.max(130, Math.round(maxStackedChars * 6.3 + 26)),
    );

    const margin = {
      top: options.title.trim().length > 0 ? 32 : 20,
      right:
        isStacked && series.length > 1
          ? stackedRightMargin
          : showDtgRightAxis
            ? 74
            : 22,
      bottom: 56,
      left: isStacked && series.length > 1 ? 54 : 74,
    };
    const innerWidth = SVG_WIDTH - margin.left - margin.right;
    const innerHeight = SVG_HEIGHT - margin.top - margin.bottom;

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
        const xs = entry.result.temperatureC;
        const ys =
          mode === 'tga'
            ? (entry.result.tga?.massSmoothedPct ?? entry.result.rawSignal)
            : (entry.result.dsc?.heatFlowSmoothed ?? entry.result.rawSignal);

        allX.push(...xs);
        let yMin = Infinity;
        let yMax = -Infinity;
        for (let i = 0; i < ys.length; i += 1) {
          if (ys[i] < yMin) yMin = ys[i];
          if (ys[i] > yMax) yMax = ys[i];
        }
        if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
          yMin = 0;
          yMax = mode === 'tga' ? 100 : 1;
        }
        const span = Math.max(1e-6, yMax - yMin);
        mins.push(yMin);
        maxs.push(yMax);
        spans.push(span);

        return { entry, xs, ys, yMin, yMax, span };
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

      const xMinRaw = allX.length > 0 ? Math.min(...allX) : 25;
      let xMaxRaw = allX.length > 0 ? Math.max(...allX) : 800;
      if (xMaxRaw <= xMinRaw) xMaxRaw = xMinRaw + 100;
      if (!Number.isFinite(globalYMin) || !Number.isFinite(globalYMax)) {
        globalYMin = 0;
        globalYMax = mode === 'tga' ? 100 : 1;
      }
      if (globalYMax <= globalYMin) {
        globalYMax = globalYMin + (mode === 'tga' ? 10 : 1);
      }

      const xPad = (xMaxRaw - xMinRaw) * 0.025;
      const yTotalSpan = globalYMax - globalYMin;
      const topExtra = mode === 'dsc' && options.showEventMarkers ? 0.14 : 0.07;
      const bottomExtra =
        mode === 'dsc' && options.showEventMarkers ? 0.14 : 0.07;

      let dtgDomain: [number, number] | null = null;
      if (showDtgRightAxis && activeEntry?.result.tga) {
        const dtgVals = activeEntry.result.tga.dtgPctPerC;
        let dMin = Infinity;
        let dMax = -Infinity;
        for (let i = 0; i < dtgVals.length; i += 1) {
          if (dtgVals[i] < dMin) dMin = dtgVals[i];
          if (dtgVals[i] > dMax) dMax = dtgVals[i];
        }
        if (Number.isFinite(dMin) && Number.isFinite(dMax)) {
          if (dMax < 0) dMax = 0;
          if (dMin > 0) dMin = 0;
          const dSpan = Math.max(0.05, dMax - dMin);
          dtgDomain = [dMin - dSpan * 0.1, dMax + dSpan * 0.1];
        }
      }

      const dscUnit = activeEntry?.result.dsc?.effectiveUnit ?? 'W/g';
      const dscConv = activeEntry?.result.dsc?.convention ?? 'exo_down';
      const convHint = dscConv === 'exo_down' ? 'Endo ↑' : 'Exo ↑';

      const yLabel =
        mode === 'tga'
          ? isStacked && series.length > 1
            ? 'Massa (deslocada, %)'
            : 'Massa (%)'
          : isStacked && series.length > 1
            ? `Fluxo de calor (deslocado, ${dscUnit}) — ${convHint}`
            : `Fluxo de calor (${dscUnit}) — ${convHint}`;

      return {
        curves,
        xLabel: 'Temperatura (°C)',
        yLabel,
        dtgDomain,
        autoXDomain: [xMinRaw - xPad, xMaxRaw + xPad] as [number, number],
        autoYDomain: [
          globalYMin - yTotalSpan * bottomExtra,
          globalYMax + yTotalSpan * topExtra,
        ] as [number, number],
      };
    }, [
      series,
      mode,
      isStacked,
      showDtgRightAxis,
      activeEntry,
      options.showEventMarkers,
    ]);

    const finalDomains = useMemo(() => {
      if (!plotData) {
        return {
          xDomain: [25, 800] as [number, number],
          yDomain: [0, 100] as [number, number],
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
    const dtgScale = plotData?.dtgDomain
      ? scaleLinear().domain(plotData.dtgDomain).range([innerHeight, 0])
      : null;

    const xTicks = xScale.ticks(8);
    const yTicks = yScale.ticks(6);
    const dtgTicks = dtgScale ? dtgScale.ticks(5) : [];
    const xSpan = Math.abs(finalDomains.xDomain[1] - finalDomains.xDomain[0]);
    const ySpan = finalDomains.yDomain[1] - finalDomains.yDomain[0];
    const dtgSpan = plotData?.dtgDomain
      ? plotData.dtgDomain[1] - plotData.dtgDomain[0]
      : 1;

    const activeCurveItem =
      plotData?.curves.find((c) => c.entry.isActive) ??
      plotData?.curves[0] ??
      null;

    // Marcadores anticolisão de etapas TGA (T_onset e T_max DTG)
    const tgaStepMarkers = useMemo(() => {
      if (
        mode !== 'tga' ||
        !options.showStepMarkers ||
        !activeCurveItem ||
        !activeCurveItem.entry.result.tga
      ) {
        return [];
      }
      const { entry, xs, ys, offset } = activeCurveItem;
      const steps = entry.result.tga!.steps;

      const placed: Array<{
        id: string;
        px: number;
        py: number;
        labelX: number;
        labelY: number;
        textAnchor: 'start' | 'middle';
        label: string;
        color: string;
      }> = [];

      const boxesOverlap = (
        ax: number,
        ay: number,
        aw: number,
        ah: number,
        bx: number,
        by: number,
        bw: number,
        bh: number,
      ) =>
        Math.abs(ax - bx) < (aw + bw) * 0.5 &&
        Math.abs(ay - by) < (ah + bh) * 0.5;

      const labelW = 84;
      const labelH = 14;

      for (const step of steps) {
        // 1. Tonset: acima do ombro inicial da curva
        const pxOn = xScale(step.tOnsetC);
        if (Number.isFinite(pxOn) && pxOn >= 18 && pxOn <= innerWidth - 18) {
          const pyOn = yScale(interpolateYAt(xs, ys, step.tOnsetC) + offset);
          if (Number.isFinite(pyOn)) {
            let labelY = Math.max(14, pyOn - 14);
            let attempts = 0;
            while (
              attempts < 5 &&
              placed.some((p) => {
                const pCenterX = p.textAnchor === 'start' ? p.labelX + labelW * 0.5 : p.labelX;
                return boxesOverlap(pxOn, labelY, labelW, labelH, pCenterX, p.labelY, labelW, labelH);
              })
            ) {
              labelY = Math.max(14, pyOn - 14 - (attempts + 1) * 14);
              attempts += 1;
            }
            placed.push({
              id: `onset-${step.index}`,
              px: pxOn,
              py: pyOn,
              labelX: pxOn,
              labelY,
              textAnchor: 'middle',
              label: `Ton ${formatTickValue(step.tOnsetC, 50)} °C`,
              color: '#0369a1',
            });
          }
        }

        // 2. Tmáx (pico DTG): deslocado para fora da curva (à direita ou abaixo do ponto de inflexão)
        const pxMax = xScale(step.tPeakDtgC);
        if (Number.isFinite(pxMax) && pxMax >= 18 && pxMax <= innerWidth - 18) {
          const pyMax = yScale(interpolateYAt(xs, ys, step.tPeakDtgC) + offset);
          if (Number.isFinite(pyMax)) {
            const canPlaceRight = pxMax + 14 + labelW <= innerWidth - 4;
            const candidatePositions: Array<{
              lx: number;
              ly: number;
              anchor: 'start' | 'middle';
            }> = canPlaceRight
              ? [
                  { lx: pxMax + 12, ly: Math.min(innerHeight - 10, Math.max(14, pyMax + 3)), anchor: 'start' },
                  { lx: pxMax + 12, ly: Math.min(innerHeight - 10, pyMax + 17), anchor: 'start' },
                  { lx: pxMax, ly: Math.min(innerHeight - 8, pyMax + 20), anchor: 'middle' },
                  { lx: pxMax + 12, ly: Math.max(14, pyMax - 12), anchor: 'start' },
                ]
              : [
                  { lx: pxMax, ly: Math.min(innerHeight - 8, pyMax + 18), anchor: 'middle' },
                  { lx: pxMax, ly: Math.min(innerHeight - 8, pyMax + 32), anchor: 'middle' },
                  { lx: pxMax, ly: Math.max(14, pyMax - 18), anchor: 'middle' },
                ];

            let chosen = candidatePositions[0];
            for (const cand of candidatePositions) {
              const candCenterX = cand.anchor === 'start' ? cand.lx + labelW * 0.5 : cand.lx;
              const collidesWithLabel = placed.some((p) => {
                const pCenterX = p.textAnchor === 'start' ? p.labelX + labelW * 0.5 : p.labelX;
                return boxesOverlap(candCenterX, cand.ly, labelW, labelH, pCenterX, p.labelY, labelW, labelH);
              });
              const collidesWithPoint = placed.some((p) =>
                boxesOverlap(candCenterX, cand.ly, labelW, labelH, p.px, p.py, 12, 12),
              );
              if (!collidesWithLabel && !collidesWithPoint) {
                chosen = cand;
                break;
              }
            }

            placed.push({
              id: `tmax-${step.index}`,
              px: pxMax,
              py: pyMax,
              labelX: chosen.lx,
              labelY: chosen.ly,
              textAnchor: chosen.anchor,
              label: `Tmáx ${formatTickValue(step.tPeakDtgC, 50)} °C`,
              color: '#b91c1c',
            });
          }
        }
      }
      return placed;
    }, [mode, options.showStepMarkers, activeCurveItem, xScale, yScale, innerWidth, innerHeight]);

    // Marcadores anticolisão de eventos DSC (Tg, Tonset, Tc/Tcc/Tm)
    const dscEventMarkers = useMemo(() => {
      if (
        mode !== 'dsc' ||
        !options.showEventMarkers ||
        !activeCurveItem ||
        !activeCurveItem.entry.result.dsc
      ) {
        return [];
      }
      const { entry, xs, ys, offset } = activeCurveItem;
      const dsc = entry.result.dsc!;

      const placed: Array<{
        id: string;
        px: number;
        py: number;
        labelX: number;
        labelY: number;
        textAnchor: 'start' | 'middle' | 'end';
        label: string;
        color: string;
      }> = [];

      const labelW = 84;
      const labelH = 14;

      const tryPlace = (
        id: string,
        tempC: number,
        label: string,
        color: string,
        preferBelow: boolean,
        isOnset = false,
      ) => {
        const px = xScale(tempC);
        if (!Number.isFinite(px) || px < 18 || px > innerWidth - 18) return;
        const yVal = interpolateYAt(xs, ys, tempC) + offset;
        const py = yScale(yVal);
        if (!Number.isFinite(py)) return;

        // Para Ton próximo à base/subida de picos adjacentes, desloca levemente à esquerda e dá respiro vertical
        const useLeftShift = isOnset && px > labelW + 14;
        const labelX = useLeftShift ? px - 8 : px;
        const textAnchor: 'start' | 'middle' | 'end' = useLeftShift
          ? 'end'
          : 'middle';
        const candCenterX =
          textAnchor === 'end' ? labelX - labelW * 0.5 : labelX;

        const baseGap = isOnset ? 22 : 16;
        let labelY = preferBelow
          ? Math.min(innerHeight - 8, py + baseGap)
          : Math.max(14, py - baseGap + 2);

        let attempts = 0;
        while (
          attempts < 6 &&
          placed.some((p) => {
            const pCenterX =
              p.textAnchor === 'end'
                ? p.labelX - labelW * 0.5
                : p.textAnchor === 'start'
                  ? p.labelX + labelW * 0.5
                  : p.labelX;
            const hitsLabel =
              Math.abs(pCenterX - candCenterX) < labelW &&
              Math.abs(p.labelY - labelY) < labelH;
            const hitsPoint =
              Math.abs(p.px - candCenterX) < labelW * 0.55 &&
              Math.abs(p.py - labelY) < 12;
            return hitsLabel || hitsPoint;
          })
        ) {
          const step = (attempts + 1) * 14;
          labelY = preferBelow
            ? Math.min(innerHeight - 8, py + baseGap + step)
            : Math.max(14, py - baseGap + 2 - step);
          attempts += 1;
        }

        placed.push({ id, px, py, labelX, labelY, textAnchor, label, color });
      };

      if (dsc.primaryTg) {
        tryPlace(
          'tg-mid',
          dsc.primaryTg.tMidC,
          `Tg ${formatTickValue(dsc.primaryTg.tMidC, 50)} °C`,
          '#7c3aed',
          false,
        );
      }

      for (const peak of dsc.peaks) {
        const sym =
          peak.role === 'melting'
            ? 'Tm'
            : peak.role === 'cold_crystallization'
              ? 'Tcc'
              : peak.role === 'crystallization'
                ? 'Tc'
                : `P${peak.index}`;
        const isUp =
          (dsc.convention === 'exo_down' && peak.type === 'endothermic') ||
          (dsc.convention === 'exo_up' && peak.type === 'exothermic');
        tryPlace(
          `pk-${peak.index}`,
          peak.tPeakC,
          `${sym} ${formatTickValue(peak.tPeakC, 50)} °C`,
          peak.type === 'endothermic' ? '#0369a1' : '#b45309',
          !isUp,
        );
        tryPlace(
          `onset-${peak.index}`,
          peak.tOnsetC,
          `Ton ${formatTickValue(peak.tOnsetC, 50)} °C`,
          '#475569',
          isUp,
          true,
        );
      }

      return placed;
    }, [mode, options.showEventMarkers, activeCurveItem, xScale, yScale, innerWidth, innerHeight]);

    const resolvedTitle = options.title.trim();
    const frameStroke = options.publicationMode ? '#0f172a' : '#334155';
    const gridStroke = options.publicationMode ? '#e2e8f0' : '#f1f5f9';
    const tickFontSize = options.publicationMode ? 11.5 : 10.5;
    const axisLabelSize = options.publicationMode ? 13 : 12;

    const showOverlayLegend =
      !isStacked && plotData !== null && plotData.curves.length > 1;
    const legendFontSize = 10.5;
    const legendLineH = 16;
    const legendBoxW = showOverlayLegend
      ? Math.min(
          250,
          Math.max(
            135,
            ...plotData.curves.map((c) => c.entry.name.length * 6.1 + 42),
          ),
        )
      : 0;
    const legendBoxH = showOverlayLegend
      ? plotData.curves.length * legendLineH + 10
      : 0;
    const legendX =
      mode === 'tga' ? 10 : Math.max(10, innerWidth - legendBoxW - 10);
    const legendY = mode === 'tga' ? Math.max(10, innerHeight - legendBoxH - 10) : 10;

    return (
      <section className="rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra de controles do gráfico */}
        <div className="border-b border-slate-200/80 px-3.5 py-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Toggle Sobreposto / Empilhado */}
              <div
                role="group"
                aria-label="Disposição das curvas"
                className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]"
              >
                {(
                  [
                    { value: 'overlay', label: 'Sobreposto' },
                    { value: 'stacked', label: 'Empilhado (Offset)' },
                  ] as const
                ).map((item) => {
                  const active = options.multiSampleMode === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() =>
                        onChangeOptions({
                          ...options,
                          multiSampleMode: item.value,
                        })
                      }
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <Switch
                checked={options.showGrid}
                onChange={(checked) =>
                  onChangeOptions({ ...options, showGrid: checked })
                }
                label="Grade"
              />

              {mode === 'tga' ? (
                <>
                  <Switch
                    checked={options.showDtg && !isStacked}
                    disabled={isStacked}
                    title={
                      isStacked
                        ? 'DTG disponível apenas no modo Sobreposto'
                        : undefined
                    }
                    onChange={(checked) =>
                      onChangeOptions({ ...options, showDtg: checked })
                    }
                    label="Mostrar DTG"
                  />
                  <Switch
                    checked={options.showStepMarkers}
                    onChange={(checked) =>
                      onChangeOptions({ ...options, showStepMarkers: checked })
                    }
                    label="Marcadores de etapas"
                  />
                </>
              ) : (
                <>
                  <Switch
                    checked={options.showDscAreas}
                    onChange={(checked) =>
                      onChangeOptions({ ...options, showDscAreas: checked })
                    }
                    label="Linha de base & Áreas (ΔH)"
                  />
                  <Switch
                    checked={options.showEventMarkers}
                    onChange={(checked) =>
                      onChangeOptions({ ...options, showEventMarkers: checked })
                    }
                    label="Marcadores de eventos"
                  />
                </>
              )}

              <Switch
                checked={options.publicationMode}
                onChange={(checked) =>
                  onChangeOptions({ ...options, publicationMode: checked })
                }
                label="Publicação"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDrawerOpen((prev) => !prev)}
                aria-expanded={drawerOpen}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  drawerOpen
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Eixos &amp; Estilo</span>
                {customCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white dark:bg-sky-500">
                    {customCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportSvg}
                disabled={!plotData}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SVG</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportPng()}
                disabled={!plotData || isExportingPng}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isExportingPng ? 'PNG…' : 'PNG (300 DPI)'}</span>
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
                    placeholder={
                      mode === 'tga'
                        ? 'Ex.: Termogravimetria (TGA / DTG)'
                        : 'Ex.: Calorimetria Exploratória Diferencial (DSC)'
                    }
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
                    T mín (°C)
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
                    T máx (°C)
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
                  aria-label={
                    mode === 'tga'
                      ? 'Termograma TGA / DTG'
                      : 'Termograma de Calorimetria Exploratória Diferencial (DSC)'
                  }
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
                    x={0}
                    y={0}
                    width={SVG_WIDTH}
                    height={SVG_HEIGHT}
                    fill="#ffffff"
                  />

                  {resolvedTitle.length > 0 && (
                    <text
                      x={margin.left + innerWidth / 2}
                      y={17}
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize={13.5}
                      fontWeight={600}
                      style={{ fontFamily: FONT_FAMILY }}
                    >
                      {resolvedTitle}
                    </text>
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
                              stroke={gridStroke}
                              strokeWidth={1}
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
                                stroke={gridStroke}
                                strokeWidth={1}
                              />
                            );
                          })}
                      </g>
                    )}

                    {/* Área plotada com clipPath */}
                    <g clipPath={`url(#${clipId})`}>
                      {/* Sombreamento de áreas ΔH e linhas de base locais no DSC */}
                      {mode === 'dsc' &&
                        options.showDscAreas &&
                        activeCurveItem?.entry.result.dsc?.peaks.map((peak) => {
                          const areaD = buildDscPeakAreaPath(
                            activeCurveItem.xs,
                            activeCurveItem.ys,
                            peak.baseline.tStartC,
                            peak.baseline.yStart,
                            peak.baseline.tEndC,
                            peak.baseline.yEnd,
                            xScale,
                            yScale,
                            activeCurveItem.offset,
                          );
                          const fill =
                            peak.type === 'endothermic' ? '#0284c7' : '#d97706';
                          return (
                            <g key={`dsc-area-${peak.index}`}>
                              {areaD && (
                                <path
                                  d={areaD}
                                  fill={fill}
                                  fillOpacity={0.14}
                                />
                              )}
                              <line
                                x1={xScale(peak.baseline.tStartC)}
                                y1={yScale(
                                  peak.baseline.yStart + activeCurveItem.offset,
                                )}
                                x2={xScale(peak.baseline.tEndC)}
                                y2={yScale(
                                  peak.baseline.yEnd + activeCurveItem.offset,
                                )}
                                stroke={fill}
                                strokeWidth={1.1}
                                strokeDasharray="4 3"
                              />
                            </g>
                          );
                        })}

                      {/* Curvas principais (Massa % ou Fluxo de Calor) */}
                      {plotData.curves.map((curve) => {
                        const d = buildPolylinePath(
                          curve.xs,
                          curve.ys,
                          xScale,
                          yScale,
                          curve.offset,
                        );
                        const isDimmed =
                          !isStacked &&
                          plotData.curves.length > 1 &&
                          !curve.entry.isActive;
                        return (
                          <path
                            key={`curve-${curve.entry.id}`}
                            d={d}
                            fill="none"
                            stroke={curve.entry.color}
                            strokeWidth={
                              curve.entry.isActive
                                ? options.lineWidth
                                : Math.max(1.2, options.lineWidth - 0.5)
                            }
                            strokeOpacity={isDimmed ? 0.55 : 1}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                        );
                      })}

                      {/* Curva DTG no eixo Y direito */}
                      {showDtgRightAxis &&
                        dtgScale &&
                        activeEntry?.result.tga && (
                          <path
                            d={buildPolylinePath(
                              activeEntry.result.temperatureC,
                              activeEntry.result.tga.dtgPctPerC,
                              xScale,
                              dtgScale,
                            )}
                            fill="none"
                            stroke="#dc2626"
                            strokeWidth={1.35}
                            strokeDasharray="5 3"
                            strokeOpacity={0.85}
                            strokeLinejoin="round"
                          />
                        )}

                      {/* Marcadores de etapas TGA */}
                      {tgaStepMarkers.map((m) => (
                        <g key={m.id}>
                          <line
                            x1={m.px}
                            y1={m.py}
                            x2={m.textAnchor === 'start' ? m.labelX - 3 : m.labelX}
                            y2={
                              m.textAnchor === 'start'
                                ? m.labelY - 3
                                : m.labelY + (m.labelY < m.py ? 3 : -9)
                            }
                            stroke={m.color}
                            strokeWidth={0.9}
                            strokeDasharray="2 2"
                          />
                          <circle
                            cx={m.px}
                            cy={m.py}
                            r={3}
                            fill={m.color}
                            stroke="#ffffff"
                            strokeWidth={1}
                          />
                          <text
                            x={m.labelX}
                            y={m.labelY}
                            textAnchor={m.textAnchor}
                            fill={m.color}
                            fontSize={9.5}
                            fontWeight={600}
                            style={{ fontFamily: FONT_FAMILY }}
                          >
                            {m.label}
                          </text>
                        </g>
                      ))}

                      {/* Marcadores de eventos DSC */}
                      {dscEventMarkers.map((m) => (
                        <g key={m.id}>
                          <line
                            x1={m.px}
                            y1={m.py}
                            x2={m.labelX}
                            y2={m.labelY + (m.labelY < m.py ? 3 : -9)}
                            stroke={m.color}
                            strokeWidth={0.9}
                            strokeDasharray="2 2"
                          />
                          <circle
                            cx={m.px}
                            cy={m.py}
                            r={3}
                            fill={m.color}
                            stroke="#ffffff"
                            strokeWidth={1}
                          />
                          <text
                            x={m.labelX}
                            y={m.labelY}
                            textAnchor={m.textAnchor}
                            fill={m.color}
                            fontSize={9.5}
                            fontWeight={600}
                            style={{ fontFamily: FONT_FAMILY }}
                          >
                            {m.label}
                          </text>
                        </g>
                      ))}
                    </g>

                    {/* Moldura completa do gráfico */}
                    <rect
                      x={0}
                      y={0}
                      width={innerWidth}
                      height={innerHeight}
                      fill="none"
                      stroke={frameStroke}
                      strokeWidth={1.2}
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

                    {/* Ticks do eixo Y esquerdo */}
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
                            {!showDtgRightAxis && (
                              <line
                                x1={innerWidth}
                                y1={py}
                                x2={innerWidth - 5}
                                y2={py}
                                stroke={frameStroke}
                                strokeWidth={1}
                              />
                            )}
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

                    {/* Ticks e rótulo do eixo Y direito (DTG) */}
                    {showDtgRightAxis && dtgScale && (
                      <>
                        {dtgTicks.map((t) => {
                          const py = dtgScale(t);
                          return (
                            <g key={`dtg-t-${t}`}>
                              <line
                                x1={innerWidth}
                                y1={py}
                                x2={innerWidth - 5}
                                y2={py}
                                stroke="#dc2626"
                                strokeWidth={1}
                              />
                              <text
                                x={innerWidth + 8}
                                y={py + 3.5}
                                textAnchor="start"
                                fill="#b91c1c"
                                fontSize={tickFontSize}
                                style={{ fontFamily: FONT_FAMILY }}
                              >
                                {formatTickValue(t, dtgSpan)}
                              </text>
                            </g>
                          );
                        })}
                        <text
                          x={innerWidth + 52}
                          y={innerHeight / 2}
                          textAnchor="middle"
                          fill="#b91c1c"
                          fontSize={axisLabelSize}
                          fontWeight={600}
                          transform={`rotate(90 ${innerWidth + 52} ${innerHeight / 2})`}
                          style={{ fontFamily: FONT_FAMILY }}
                        >
                          DTG (%/°C)
                        </text>
                      </>
                    )}

                    {/* Legenda em modo sobreposto multi-amostra */}
                    {showOverlayLegend && plotData && (
                      <g transform={`translate(${legendX}, ${legendY})`}>
                        <rect
                          x={0}
                          y={0}
                          width={legendBoxW}
                          height={legendBoxH}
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
                              <text
                                x={32}
                                y={cy}
                                fill="#0f172a"
                                fontSize={legendFontSize}
                                fontWeight={c.entry.isActive ? 600 : 400}
                                style={{ fontFamily: FONT_FAMILY }}
                              >
                                {truncateText(c.entry.name, 26)}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    )}

                    {/* Rótulos das amostras na margem direita livre no modo Empilhado (Offset) */}
                    {isStacked &&
                      plotData &&
                      plotData.curves.length > 1 &&
                      (() => {
                        const minDy = 14;
                        let prevY = innerHeight + minDy;
                        const labelItems = plotData.curves.map((curve) => {
                          const rightEdgeVal =
                            curve.ys[curve.ys.length - 1] ?? 0;
                          const rawY = yScale(rightEdgeVal + curve.offset) - 2;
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
                            name: truncateText(
                              curve.entry.name,
                              STACKED_LABEL_MAX_CHARS,
                            ),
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
                              fontSize={10}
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
                      ? mode === 'tga'
                        ? `${activeEntry.result.pointCount} pontos · Janela DTG = ${activeEntry.result.resolvedParams.dtgWindowSize} pts`
                        : `${activeEntry.result.pointCount} pontos · β = ${activeEntry.result.resolvedParams.heatingRateCPerMin} °C/min`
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
