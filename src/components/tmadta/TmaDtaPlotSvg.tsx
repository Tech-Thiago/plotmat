import { scaleLinear } from 'd3-scale';
import { Download, Image as ImageIcon, RotateCcw } from 'lucide-react';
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
import {
  formatDtaUnit,
  type TmaDtaResult,
} from '../../modules/tmadta/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface TmaDtaPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: TmaDtaResult;
  isActive: boolean;
}

export interface TmaDtaPlotDisplayOptions {
  showGrid: boolean;
  tmaYMode: 'strain_pct' | 'delta_l_um';
  showTgTangents: boolean;
  showDiffCteSubplot: boolean;
  showDtaMarkers: boolean;
  showDtaDerivativeSubplot: boolean;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_TMADTA_PLOT_OPTIONS: TmaDtaPlotDisplayOptions = {
  showGrid: true,
  tmaYMode: 'strain_pct',
  showTgTangents: true,
  showDiffCteSubplot: true,
  showDtaMarkers: true,
  showDtaDerivativeSubplot: false,
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface TmaDtaPlotSvgProps {
  series: readonly TmaDtaPlotSeriesEntry[];
  options: TmaDtaPlotDisplayOptions;
  onChangeOptions: (next: TmaDtaPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 430;
const SUBPLOT_HEIGHT = 148;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function buildPath(
  xs: readonly number[],
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
): string {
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

function fmtTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (span < 0.2) return v.toFixed(3).replace('.', ',');
  if (span < 3) return v.toFixed(2).replace('.', ',');
  if (span < 30) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
}

function truncateLegendLabel(name: string, maxChars = 24): string {
  return name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
}

function interpolateY(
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
  return ys[lo] + ((targetX - xs[lo]) / dx) * (ys[hi] - ys[lo]);
}

/**
 * Gráfico SVG interativo padrão publicação para TMA / Dilatometria e DTA.
 */
export const TmaDtaPlotSvg = forwardRef<SVGSVGElement, TmaDtaPlotSvgProps>(
  function TmaDtaPlotSvg(
    { series, options, onChangeOptions, activeSampleName },
    ref,
  ) {
    const internalSvgRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(ref, () => internalSvgRef.current!, []);
    const clipId = useId();
    const subClipId = useId();
    const [dragStartX, setDragStartX] = useState<number | null>(null);
    const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);

    const activeEntry = series.find((s) => s.isActive) ?? series[0] ?? null;
    const activeResult = activeEntry?.result ?? null;
    const mode = activeResult?.mode ?? 'tma';

    const showSubplot =
      (mode === 'tma' &&
        options.showDiffCteSubplot &&
        Boolean(activeResult?.tma)) ||
      (mode === 'dta' &&
        options.showDtaDerivativeSubplot &&
        Boolean(activeResult?.dta));

    const totalHeight = showSubplot ? SVG_HEIGHT + SUBPLOT_HEIGHT : SVG_HEIGHT;
    const margin = {
      top: options.title.trim() ? 42 : 24,
      right: 26,
      bottom: 50,
      left: 68,
    };
    const plotLeft = margin.left;
    const plotRight = SVG_WIDTH - margin.right;
    const plotTop = margin.top;
    const plotBottom = SVG_HEIGHT - margin.bottom;
    const plotWidth = plotRight - plotLeft;
    const plotHeight = plotBottom - plotTop;

    const { xDomain, yDomain, yLabel } = useMemo(() => {
      if (!activeResult) {
        return {
          xDomain: [0, 100] as [number, number],
          yDomain: [0, 1] as [number, number],
          yLabel: 'Sinal',
        };
      }

      let xMin = Infinity;
      let xMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;
      let yLbl = '';

      if (mode === 'tma') {
        yLbl =
          options.tmaYMode === 'strain_pct'
            ? 'Deformação térmica ΔL/L₀ (%)'
            : 'Variação dimensional ΔL (µm)';
        const compat = series.filter((s) => s.result.mode === 'tma' && s.result.tma);
        for (const s of compat) {
          const tma = s.result.tma!;
          const ys =
            options.tmaYMode === 'strain_pct' ? tma.strainPct : tma.deltaLUm;
          for (const x of tma.temperatureC) {
            if (x < xMin) xMin = x;
            if (x > xMax) xMax = x;
          }
          for (const y of ys) {
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
          }
        }
      } else {
        const unit = activeResult.dta
          ? formatDtaUnit(activeResult.dta.signalUnit)
          : 'µV';
        yLbl = `Sinal DTA ΔT (${unit})`;
        const compat = series.filter((s) => s.result.mode === 'dta' && s.result.dta);
        for (const s of compat) {
          const dta = s.result.dta!;
          for (const x of dta.temperatureC) {
            if (x < xMin) xMin = x;
            if (x > xMax) xMax = x;
          }
          for (const y of dta.signal) {
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
          }
        }
      }

      if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) {
        xMin = 0;
        xMax = 100;
      }
      if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMax <= yMin) {
        yMin = 0;
        yMax = 1;
      }
      const yPad = (yMax - yMin) * 0.1;

      return {
        xDomain: [
          options.axisLimits.xMin ?? xMin,
          options.axisLimits.xMax ?? xMax,
        ] as [number, number],
        yDomain: [
          options.axisLimits.yMin ?? yMin - yPad,
          options.axisLimits.yMax ?? yMax + yPad,
        ] as [number, number],
        yLabel: yLbl,
      };
    }, [activeResult, mode, options.axisLimits, options.tmaYMode, series]);

    const xScale = useMemo(
      () => scaleLinear().domain(xDomain).range([plotLeft, plotRight]),
      [xDomain, plotLeft, plotRight],
    );
    const yScale = useMemo(
      () => scaleLinear().domain(yDomain).range([plotBottom, plotTop]),
      [yDomain, plotBottom, plotTop],
    );

    const xTicks = useMemo(() => xScale.ticks(7), [xScale]);
    const yTicks = useMemo(() => yScale.ticks(6), [yScale]);

    // Subgráfico (CTE diferencial em TMA ou derivada em DTA) com respiro >= 24 px abaixo do título X
    const subTop = SVG_HEIGHT + 12;
    const subBottom = totalHeight - 24;
    const subplotData = useMemo(() => {
      if (!showSubplot || !activeResult) return null;
      if (mode === 'tma' && activeResult.tma) {
        return {
          xs: activeResult.tma.temperatureC,
          ys: activeResult.tma.diffCtePpmPerC,
          label: 'α(T) [10⁻⁶ °C⁻¹]',
        };
      }
      if (mode === 'dta' && activeResult.dta) {
        return {
          xs: activeResult.dta.temperatureC,
          ys: activeResult.dta.derivative,
          label: 'd(ΔT)/dT',
        };
      }
      return null;
    }, [activeResult, mode, showSubplot]);

    const subYScale = useMemo(() => {
      if (!subplotData || subplotData.ys.length === 0) {
        return scaleLinear().domain([0, 1]).range([subBottom, subTop]);
      }
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < subplotData.xs.length; i += 1) {
        const x = subplotData.xs[i];
        if (x < xDomain[0] || x > xDomain[1]) continue;
        const y = subplotData.ys[i];
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
        lo = 0;
        hi = 1;
      }
      const pad = (hi - lo) * 0.12;
      return scaleLinear()
        .domain([lo - pad, hi + pad])
        .range([subBottom, subTop]);
    }, [subplotData, xDomain, subBottom, subTop]);

    const subYTicks = useMemo(() => subYScale.ticks(4), [subYScale]);

    // Brush horizontal zoom
    const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
      if (px >= plotLeft && px <= plotRight) {
        setDragStartX(px);
        setDragCurrentX(px);
      }
    };
    const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
      if (dragStartX === null) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
      setDragCurrentX(Math.max(plotLeft, Math.min(plotRight, px)));
    };
    const handleMouseUp = () => {
      if (
        dragStartX !== null &&
        dragCurrentX !== null &&
        Math.abs(dragCurrentX - dragStartX) > 12
      ) {
        const x1 = xScale.invert(Math.min(dragStartX, dragCurrentX));
        const x2 = xScale.invert(Math.max(dragStartX, dragCurrentX));
        onChangeOptions({
          ...options,
          axisLimits: { ...options.axisLimits, xMin: x1, xMax: x2 },
        });
      }
      setDragStartX(null);
      setDragCurrentX(null);
    };

    const hasCustomZoom =
      options.axisLimits.xMin !== null ||
      options.axisLimits.xMax !== null ||
      options.axisLimits.yMin !== null ||
      options.axisLimits.yMax !== null;

    const baseName = sanitizeFileNameBase(activeSampleName ?? mode, mode);

    // Converte ppm para a unidade Y exibida no gráfico TMA
    const ppmToDisplayY = (ppm: number, L0: number) =>
      options.tmaYMode === 'strain_pct' ? ppm / 1e4 : (ppm / 1e6) * L0 * 1000;

    // Motor compartilhado de ocupação 2D: curvas, tangentes, selo Exo, legenda e todos os rótulos
    const plotLayout = useMemo(() => {
      const grid = createOccupancyGrid(plotWidth, plotHeight, 4);

      const toLocal = (xs: readonly number[], ys: readonly number[]): GridPoint[] => {
        const pts: GridPoint[] = [];
        for (let i = 0; i < xs.length; i += 1) {
          const px = xScale(xs[i]) - plotLeft;
          const py = yScale(ys[i]) - plotTop;
          pts.push({ x: px, y: py });
        }
        return pts;
      };

      const visibleModeSeries =
        mode === 'tma'
          ? series.filter((s) => s.result.mode === 'tma' && s.result.tma)
          : series.filter((s) => s.result.mode === 'dta' && s.result.dta);

      // 1. Rasteriza curvas e linhas de construção na grade
      if (mode === 'tma') {
        for (const s of visibleModeSeries) {
          const tma = s.result.tma!;
          const ys =
            options.tmaYMode === 'strain_pct' ? tma.strainPct : tma.deltaLUm;
          grid.markPolyline(toLocal(tma.temperatureC, ys), 100, 4);
        }

        if (options.showTgTangents && activeResult?.tma?.glassTransition) {
          const tma = activeResult.tma;
          const tg = tma.glassTransition!;
          const L0 = tma.initialLengthMm;
          const toDisplay = (ppm: number) =>
            options.tmaYMode === 'strain_pct' ? ppm / 1e4 : (ppm / 1e6) * L0 * 1000;

          const tPreStart = tg.preFit.rangeC[0];
          const tPreEnd = Math.min(
            xDomain[1],
            tg.tgC + (xDomain[1] - xDomain[0]) * 0.12,
          );
          const yPre1 = toDisplay(
            tg.preFit.interceptPpm + tg.preFit.alphaPpmPerC * tPreStart,
          );
          const yPre2 = toDisplay(
            tg.preFit.interceptPpm + tg.preFit.alphaPpmPerC * tPreEnd,
          );

          const tPostStart = Math.max(
            xDomain[0],
            tg.tgC - (xDomain[1] - xDomain[0]) * 0.12,
          );
          const tPostEnd = tg.postFit.rangeC[1];
          const yPost1 = toDisplay(
            tg.postFit.interceptPpm + tg.postFit.alphaPpmPerC * tPostStart,
          );
          const yPost2 = toDisplay(
            tg.postFit.interceptPpm + tg.postFit.alphaPpmPerC * tPostEnd,
          );

          const tgX = xScale(tg.tgC) - plotLeft;
          const tgY = yScale(toDisplay(tg.strainAtTgPpm)) - plotTop;

          grid.markPolyline(
            [
              { x: xScale(tPreStart) - plotLeft, y: yScale(yPre1) - plotTop },
              { x: xScale(tPreEnd) - plotLeft, y: yScale(yPre2) - plotTop },
            ],
            90,
            3,
          );
          grid.markPolyline(
            [
              { x: xScale(tPostStart) - plotLeft, y: yScale(yPost1) - plotTop },
              { x: xScale(tPostEnd) - plotLeft, y: yScale(yPost2) - plotTop },
            ],
            90,
            3,
          );
          grid.markPolyline(
            [
              { x: tgX, y: tgY },
              { x: tgX, y: plotHeight },
            ],
            65,
            2,
          );
          grid.markPoint(tgX, tgY, 6, 150);
        }
      } else {
        for (const s of visibleModeSeries) {
          const dta = s.result.dta!;
          grid.markPolyline(toLocal(dta.temperatureC, dta.signal), 100, 4);
        }

        if (options.showDtaMarkers && activeResult?.dta) {
          for (const ev of activeResult.dta.events) {
            grid.markPolyline(
              [
                {
                  x: xScale(ev.baselineLine.t1) - plotLeft,
                  y: yScale(ev.baselineLine.y1) - plotTop,
                },
                {
                  x: xScale(ev.baselineLine.t2) - plotLeft,
                  y: yScale(ev.baselineLine.y2) - plotTop,
                },
              ],
              70,
              2,
            );
            grid.markPolyline(
              [
                {
                  x: xScale(ev.tOnsetC) - plotLeft,
                  y: yScale(ev.onsetTangent.y1) - plotTop,
                },
                {
                  x: xScale(ev.onsetTangent.t2) - plotLeft,
                  y: yScale(ev.onsetTangent.y2) - plotTop,
                },
              ],
              95,
              3,
            );
            grid.markPoint(
              xScale(ev.tOnsetC) - plotLeft,
              yScale(ev.onsetTangent.y1) - plotTop,
              5,
              130,
            );
            grid.markPoint(
              xScale(ev.tPeakC) - plotLeft,
              yScale(ev.peakSignal) - plotTop,
              6,
              140,
            );
          }

          if (activeResult.dta.tgStep) {
            const tgMidX = xScale(activeResult.dta.tgStep.tgMidC) - plotLeft;
            if (Number.isFinite(tgMidX) && tgMidX >= 0 && tgMidX <= plotWidth) {
              grid.markPolyline(
                [
                  { x: tgMidX, y: 0 },
                  { x: tgMidX, y: plotHeight },
                ],
                65,
                2,
              );
            }
          }
        }
      }

      // 2. Posiciona selo Exo ↑/↓ (em DTA) e legenda multi-curva via placeFloatingBox
      const exoBadgeBox =
        mode === 'dta' && activeResult?.dta
          ? placeFloatingBox(
              grid,
              { width: 68, height: 22 },
              { width: plotWidth, height: plotHeight },
              {
                preferredOrder: ['top-right', 'top-left', 'bottom-right', 'bottom-left'],
                margin: 8,
              },
            )
          : null;

      const legendItems =
        visibleModeSeries.length >= 2
          ? visibleModeSeries.map((s) => ({
              ...s,
              shortName: truncateLegendLabel(s.name, 22),
            }))
          : [];

      const legendBox =
        legendItems.length >= 2
          ? placeFloatingBox(
              grid,
              {
                width: Math.min(
                  220,
                  Math.max(
                    118,
                    ...legendItems.map(
                      (item) => estimateLabelWidth(item.shortName, 10) + 34,
                    ),
                  ),
                ),
                height: 12 + legendItems.length * 16,
              },
              { width: plotWidth, height: plotHeight },
              {
                preferredOrder: [
                  'top-left',
                  'top-right',
                  'bottom-left',
                  'bottom-right',
                  'top-center',
                  'bottom-center',
                ],
                margin: 10,
              },
            )
          : null;

      // 3. Posiciona TODOS os rótulos em uma única chamada a placeSmartLabels
      const labelInputs: SmartLabelInput[] = [];
      const labelColors = new Map<string, string>();

      if (mode === 'tma' && options.showTgTangents && activeResult?.tma?.glassTransition) {
        const tma = activeResult.tma;
        const tg = tma.glassTransition!;
        const L0 = tma.initialLengthMm;
        const toDisplay = (ppm: number) =>
          options.tmaYMode === 'strain_pct' ? ppm / 1e4 : (ppm / 1e6) * L0 * 1000;
        const tgX = xScale(tg.tgC) - plotLeft;
        const tgY = yScale(toDisplay(tg.strainAtTgPpm)) - plotTop;
        if (
          Number.isFinite(tgX) &&
          Number.isFinite(tgY) &&
          tgX >= 0 &&
          tgX <= plotWidth &&
          tgY >= 0 &&
          tgY <= plotHeight
        ) {
          labelInputs.push({
            id: 'tma-tg',
            text: `T_g = ${tg.tgC.toFixed(1).replace('.', ',')} °C`,
            anchorX: tgX,
            anchorY: tgY,
            priority: 100,
            fontSize: 10.5,
            preferredSide: 'top',
          });
          labelColors.set('tma-tg', '#b91c1c');
        }
      }

      if (mode === 'dta' && options.showDtaMarkers && activeResult?.dta) {
        const dta = activeResult.dta;
        if (dta.tgStep) {
          const tgMidX = xScale(dta.tgStep.tgMidC) - plotLeft;
          const tgSignal = interpolateY(dta.temperatureC, dta.signal, dta.tgStep.tgMidC);
          const tgMidY = yScale(tgSignal) - plotTop;
          if (Number.isFinite(tgMidX) && tgMidX >= 0 && tgMidX <= plotWidth) {
            labelInputs.push({
              id: 'dta-tg',
              text: `T_g ≈ ${dta.tgStep.tgMidC.toFixed(0)} °C`,
              anchorX: tgMidX,
              anchorY: Number.isFinite(tgMidY)
                ? Math.max(16, Math.min(plotHeight - 16, tgMidY))
                : 24,
              priority: 100,
              fontSize: 10,
              preferredSide: 'top',
            });
            labelColors.set('dta-tg', '#6d28d9');
          }
        }

        const maxAmp = dta.events.reduce(
          (m, ev) => Math.max(m, Math.abs(ev.signedAmplitude)),
          1e-9,
        );
        for (const ev of dta.events) {
          const px = xScale(ev.tPeakC) - plotLeft;
          const py = yScale(ev.peakSignal) - plotTop;
          if (
            !Number.isFinite(px) ||
            !Number.isFinite(py) ||
            px < 0 ||
            px > plotWidth ||
            py < 0 ||
            py > plotHeight
          ) {
            continue;
          }
          const id = `dta-ev-${ev.index}`;
          const priority = 20 + (Math.abs(ev.signedAmplitude) / maxAmp) * 60;
          labelInputs.push({
            id,
            text: `${ev.type === 'exothermic' ? 'Exo' : 'Endo'} ${ev.tPeakC.toFixed(0)} °C (on: ${ev.tOnsetC.toFixed(0)})`,
            anchorX: px,
            anchorY: py,
            priority,
            fontSize: 10,
            preferredSide: ev.signedAmplitude >= 0 ? 'top' : 'bottom',
          });
          labelColors.set(id, ev.type === 'exothermic' ? '#dc2626' : '#2563eb');
        }
      }

      const smartLabels = placeSmartLabels(
        grid,
        labelInputs,
        { width: plotWidth, height: plotHeight },
        { margin: 8 },
      );

      return {
        exoBadgeBox,
        legendItems,
        legendBox,
        smartLabels,
        labelColors,
      };
    }, [
      activeResult,
      mode,
      options.showDtaMarkers,
      options.showTgTangents,
      options.tmaYMode,
      plotHeight,
      plotLeft,
      plotTop,
      plotWidth,
      series,
      xDomain,
      xScale,
      yScale,
    ]);

    return (
      <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onChangeOptions({ ...options, showGrid: !options.showGrid })
              }
              className={`rounded border px-2 py-1 font-medium ${
                options.showGrid
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
              }`}
            >
              Grade
            </button>

            {mode === 'tma' && (
              <>
                <div className="inline-flex overflow-hidden rounded border border-slate-300 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        tmaYMode: 'strain_pct',
                        axisLimits: { ...options.axisLimits, yMin: null, yMax: null },
                      })
                    }
                    className={`px-2 py-1 font-medium ${
                      options.tmaYMode === 'strain_pct'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-slate-600 dark:bg-[#111827] dark:text-slate-300'
                    }`}
                  >
                    ΔL/L₀ (%)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        tmaYMode: 'delta_l_um',
                        axisLimits: { ...options.axisLimits, yMin: null, yMax: null },
                      })
                    }
                    className={`px-2 py-1 font-medium ${
                      options.tmaYMode === 'delta_l_um'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-slate-600 dark:bg-[#111827] dark:text-slate-300'
                    }`}
                  >
                    ΔL (µm)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      showTgTangents: !options.showTgTangents,
                    })
                  }
                  className={`rounded border px-2 py-1 font-medium ${
                    options.showTgTangents
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                  }`}
                >
                  Tangentes T_g
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      showDiffCteSubplot: !options.showDiffCteSubplot,
                    })
                  }
                  className={`rounded border px-2 py-1 font-medium ${
                    options.showDiffCteSubplot
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                  }`}
                >
                  α(T) diferencial
                </button>
              </>
            )}

            {mode === 'dta' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      showDtaMarkers: !options.showDtaMarkers,
                    })
                  }
                  className={`rounded border px-2 py-1 font-medium ${
                    options.showDtaMarkers
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                  }`}
                >
                  Onset & Picos
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      showDtaDerivativeSubplot: !options.showDtaDerivativeSubplot,
                    })
                  }
                  className={`rounded border px-2 py-1 font-medium ${
                    options.showDtaDerivativeSubplot
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                  }`}
                >
                  Derivada d(ΔT)/dT
                </button>
              </>
            )}

            {hasCustomZoom && (
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({
                    ...options,
                    axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2 py-1 font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/60 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70"
              >
                <RotateCcw className="h-3 w-3" />
                Resetar zoom
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                internalSvgRef.current &&
                exportSvgFile(internalSvgRef.current, {
                  widthMm: 160,
                  heightMm: 100,
                  fileName: `${baseName}_${mode}.svg`,
                })
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
            >
              <Download className="h-3 w-3" />
              SVG
            </button>
            <button
              type="button"
              onClick={() =>
                internalSvgRef.current &&
                void exportPngFile(internalSvgRef.current, {
                  widthMm: 160,
                  heightMm: 100,
                  dpi: 600,
                  fileName: `${baseName}_${mode}_600dpi.png`,
                })
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
            >
              <ImageIcon className="h-3 w-3" />
              PNG 600 DPI
            </button>
          </div>
        </div>

        {/* Área SVG */}
        <div className="p-3 sm:p-4">
          <div className="overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
            <svg
              ref={internalSvgRef}
              viewBox={`0 0 ${SVG_WIDTH} ${totalHeight}`}
              className="block h-auto w-full select-none"
              style={{ fontFamily: FONT_FAMILY }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              <defs>
                <clipPath id={clipId}>
                  <rect x={plotLeft} y={plotTop} width={plotWidth} height={plotHeight} />
                </clipPath>
                <clipPath id={subClipId}>
                  <rect
                    x={plotLeft}
                    y={subTop}
                    width={plotWidth}
                    height={Math.max(1, subBottom - subTop)}
                  />
                </clipPath>
              </defs>

              <rect
                data-export-bg="true"
                x={0}
                y={0}
                width={SVG_WIDTH}
                height={totalHeight}
                fill="#ffffff"
              />

              {options.title.trim() && (
                <SciText
                  text={options.title}
                  x={SVG_WIDTH / 2}
                  y={22}
                  textAnchor="middle"
                  fontSize={14}
                  fontWeight={600}
                  fill="#0f172a"
                />
              )}

              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={1}>
                  {xTicks.map((t) => (
                    <line
                      key={`gx-${t}`}
                      x1={xScale(t)}
                      y1={plotTop}
                      x2={xScale(t)}
                      y2={plotBottom}
                    />
                  ))}
                  {yTicks.map((t) => (
                    <line
                      key={`gy-${t}`}
                      x1={plotLeft}
                      y1={yScale(t)}
                      x2={plotRight}
                      y2={yScale(t)}
                    />
                  ))}
                </g>
              )}

              <rect
                x={plotLeft}
                y={plotTop}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#0f172a"
                strokeWidth={1.25}
              />

              {xTicks.map((t) => {
                const px = xScale(t);
                return (
                  <g key={`xt-${t}`}>
                    <line
                      x1={px}
                      y1={plotBottom}
                      x2={px}
                      y2={plotBottom + 5}
                      stroke="#0f172a"
                    />
                    <text
                      x={px}
                      y={plotBottom + 18}
                      textAnchor="middle"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtTick(t, xDomain[1] - xDomain[0])}
                    </text>
                  </g>
                );
              })}

              {yTicks.map((t) => {
                const py = yScale(t);
                return (
                  <g key={`yt-${t}`}>
                    <line
                      x1={plotLeft - 5}
                      y1={py}
                      x2={plotLeft}
                      y2={py}
                      stroke="#0f172a"
                    />
                    <text
                      x={plotLeft - 9}
                      y={py + 4}
                      textAnchor="end"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtTick(t, yDomain[1] - yDomain[0])}
                    </text>
                  </g>
                );
              })}

              <text
                x={(plotLeft + plotRight) / 2}
                y={plotBottom + 37}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="#0f172a"
              >
                Temperatura (°C)
              </text>
              <text
                x={18}
                y={(plotTop + plotBottom) / 2}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="#0f172a"
                transform={`rotate(-90, 18, ${(plotTop + plotBottom) / 2})`}
              >
                {yLabel}
              </text>

              <g clipPath={`url(#${clipId})`}>
                {/* ===== CURVAS TMA ===== */}
                {mode === 'tma' &&
                  series
                    .filter((s) => s.result.mode === 'tma' && s.result.tma)
                    .map((s) => {
                      const tma = s.result.tma!;
                      const ys =
                        options.tmaYMode === 'strain_pct'
                          ? tma.strainPct
                          : tma.deltaLUm;
                      return (
                        <path
                          key={s.id}
                          d={buildPath(tma.temperatureC, ys, xScale, yScale)}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={s.isActive ? 2.2 : 1.5}
                          opacity={s.isActive ? 1 : 0.75}
                        />
                      );
                    })}

                {/* Retas tangentes α1 e α2 extrapoladas até Tg */}
                {mode === 'tma' &&
                  options.showTgTangents &&
                  activeResult?.tma?.glassTransition && (() => {
                    const tma = activeResult.tma;
                    const tg = tma.glassTransition!;
                    const L0 = tma.initialLengthMm;
                    const tPreStart = tg.preFit.rangeC[0];
                    const tPreEnd = Math.min(xDomain[1], tg.tgC + (xDomain[1] - xDomain[0]) * 0.12);
                    const yPre1 = ppmToDisplayY(
                      tg.preFit.interceptPpm + tg.preFit.alphaPpmPerC * tPreStart,
                      L0,
                    );
                    const yPre2 = ppmToDisplayY(
                      tg.preFit.interceptPpm + tg.preFit.alphaPpmPerC * tPreEnd,
                      L0,
                    );

                    const tPostStart = Math.max(xDomain[0], tg.tgC - (xDomain[1] - xDomain[0]) * 0.12);
                    const tPostEnd = tg.postFit.rangeC[1];
                    const yPost1 = ppmToDisplayY(
                      tg.postFit.interceptPpm + tg.postFit.alphaPpmPerC * tPostStart,
                      L0,
                    );
                    const yPost2 = ppmToDisplayY(
                      tg.postFit.interceptPpm + tg.postFit.alphaPpmPerC * tPostEnd,
                      L0,
                    );

                    const tgX = xScale(tg.tgC);
                    const tgY = yScale(ppmToDisplayY(tg.strainAtTgPpm, L0));

                    return (
                      <g>
                        <line
                          x1={xScale(tPreStart)}
                          y1={yScale(yPre1)}
                          x2={xScale(tPreEnd)}
                          y2={yScale(yPre2)}
                          stroke="#059669"
                          strokeWidth={1.6}
                          strokeDasharray="5,3"
                        />
                        <line
                          x1={xScale(tPostStart)}
                          y1={yScale(yPost1)}
                          x2={xScale(tPostEnd)}
                          y2={yScale(yPost2)}
                          stroke="#d97706"
                          strokeWidth={1.6}
                          strokeDasharray="5,3"
                        />
                        <line
                          x1={tgX}
                          y1={tgY}
                          x2={tgX}
                          y2={plotBottom}
                          stroke="#dc2626"
                          strokeWidth={1.2}
                          strokeDasharray="3,2"
                        />
                        <circle
                          cx={tgX}
                          cy={tgY}
                          r={4.5}
                          fill="#dc2626"
                          stroke="#ffffff"
                          strokeWidth={1.2}
                        />
                      </g>
                    );
                  })()}

                {/* ===== CURVAS DTA ===== */}
                {mode === 'dta' &&
                  series
                    .filter((s) => s.result.mode === 'dta' && s.result.dta)
                    .map((s) => {
                      const dta = s.result.dta!;
                      return (
                        <path
                          key={s.id}
                          d={buildPath(dta.temperatureC, dta.signal, xScale, yScale)}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={s.isActive ? 2.2 : 1.5}
                          opacity={s.isActive ? 1 : 0.75}
                        />
                      );
                    })}

                {/* Bases locais, tangentes de onset e marcadores geométricos DTA (dentro do clip) */}
                {mode === 'dta' &&
                  options.showDtaMarkers &&
                  activeResult?.dta &&
                  (() => {
                    const tgMidX = activeResult.dta.tgStep
                      ? xScale(activeResult.dta.tgStep.tgMidC)
                      : null;
                    return (
                      <g>
                        {activeResult.dta.events.map((ev) => {
                          const isExo = ev.type === 'exothermic';
                          const color = isExo ? '#dc2626' : '#2563eb';
                          const px = xScale(ev.tPeakC);
                          const py = yScale(ev.peakSignal);
                          const ox = xScale(ev.tOnsetC);
                          const oy = yScale(ev.onsetTangent.y1);
                          return (
                            <g key={`dta-ev-${ev.index}`}>
                              <line
                                x1={xScale(ev.baselineLine.t1)}
                                y1={yScale(ev.baselineLine.y1)}
                                x2={xScale(ev.baselineLine.t2)}
                                y2={yScale(ev.baselineLine.y2)}
                                stroke="#64748b"
                                strokeWidth={1.2}
                                strokeDasharray="4,3"
                              />
                              <line
                                x1={ox}
                                y1={oy}
                                x2={xScale(ev.onsetTangent.t2)}
                                y2={yScale(ev.onsetTangent.y2)}
                                stroke="#059669"
                                strokeWidth={1.3}
                                strokeDasharray="3,2"
                              />
                              <circle cx={ox} cy={oy} r={3.2} fill="#059669" />
                              <circle cx={px} cy={py} r={3.8} fill={color} />
                            </g>
                          );
                        })}

                        {activeResult.dta.tgStep && tgMidX !== null && (
                          <line
                            x1={tgMidX}
                            y1={plotTop}
                            x2={tgMidX}
                            y2={plotBottom}
                            stroke="#7c3aed"
                            strokeWidth={1.2}
                            strokeDasharray="4,3"
                          />
                        )}
                      </g>
                    );
                  })()}

                {dragStartX !== null && dragCurrentX !== null && (
                  <rect
                    x={Math.min(dragStartX, dragCurrentX)}
                    y={plotTop}
                    width={Math.abs(dragCurrentX - dragStartX)}
                    height={plotHeight}
                    fill="#3b82f6"
                    fillOpacity={0.14}
                    stroke="#2563eb"
                    strokeDasharray="3,2"
                  />
                )}
              </g>

              {/* Camada de anotações (TMA T_g e DTA T_g/Exo/Endo) fora do clipPath */}
              {plotLayout.smartLabels.length > 0 && (
                <g transform={`translate(${plotLeft}, ${plotTop})`}>
                  {plotLayout.smartLabels.map((lbl) => {
                    const color = plotLayout.labelColors.get(lbl.id) ?? '#0f172a';
                    return (
                      <g key={`smart-${lbl.id}`}>
                        {lbl.leaderLine && (
                          <line
                            x1={lbl.leaderLine.x1}
                            y1={lbl.leaderLine.y1}
                            x2={lbl.leaderLine.x2}
                            y2={lbl.leaderLine.y2}
                            stroke={color}
                            strokeWidth={0.95}
                            strokeDasharray="2.5,2"
                            strokeOpacity={0.75}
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
                          fontSize={mode === 'tma' ? 10.5 : 10}
                          fontWeight={600}
                          fill={color}
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Legenda SVG adaptativa quando há 2 ou mais amostras sobrepostas */}
              {plotLayout.legendBox && plotLayout.legendItems.length >= 2 && (
                <g
                  transform={`translate(${plotLeft + plotLayout.legendBox.x}, ${plotTop + plotLayout.legendBox.y})`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={plotLayout.legendBox.width}
                    height={plotLayout.legendBox.height}
                    rx={4}
                    fill="#ffffff"
                    fillOpacity={0.92}
                    stroke="#cbd5e1"
                  />
                  {plotLayout.legendItems.map((item, idx) => {
                    const rowY = 14 + idx * 16;
                    return (
                      <g key={`leg-${item.id}`}>
                        <line
                          x1={8}
                          y1={rowY - 3}
                          x2={24}
                          y2={rowY - 3}
                          stroke={item.color}
                          strokeWidth={item.isActive ? 2.4 : 1.6}
                        />
                        <SciText
                          text={item.shortName}
                          x={29}
                          y={rowY}
                          fontSize={10}
                          fontWeight={item.isActive ? 600 : 400}
                          fill="#0f172a"
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Seta de direção Endo / Exo em DTA posicionada via occupancyGrid */}
              {mode === 'dta' && activeResult?.dta && plotLayout.exoBadgeBox && (
                <g
                  transform={`translate(${plotLeft + plotLayout.exoBadgeBox.x}, ${plotTop + plotLayout.exoBadgeBox.y})`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={plotLayout.exoBadgeBox.width}
                    height={plotLayout.exoBadgeBox.height}
                    rx={4}
                    fill="#ffffff"
                    fillOpacity={0.92}
                    stroke="#cbd5e1"
                  />
                  <text
                    x={plotLayout.exoBadgeBox.width / 2}
                    y={14.5}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight={700}
                    fill="#334155"
                  >
                    {activeResult.dta.exoDirection === 'exo_up'
                      ? 'Exo ↑'
                      : 'Exo ↓'}
                  </text>
                </g>
              )}

              {/* Subgráfico inferior: CTE diferencial α(T) ou Derivada DTA */}
              {showSubplot && subplotData && (
                <g>
                  <rect
                    x={plotLeft}
                    y={subTop}
                    width={plotWidth}
                    height={subBottom - subTop}
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth={1}
                  />
                  {subYTicks.map((t) => {
                    const py = subYScale(t);
                    return (
                      <g key={`syt-${t}`}>
                        <line
                          x1={plotLeft - 4}
                          y1={py}
                          x2={plotLeft}
                          y2={py}
                          stroke="#0f172a"
                        />
                        <text
                          x={plotLeft - 7}
                          y={py + 3}
                          textAnchor="end"
                          fontSize={9.5}
                          fill="#475569"
                        >
                          {fmtTick(t, subYScale.domain()[1] - subYScale.domain()[0])}
                        </text>
                      </g>
                    );
                  })}
                  <g clipPath={`url(#${subClipId})`}>
                    <path
                      d={buildPath(subplotData.xs, subplotData.ys, xScale, subYScale)}
                      fill="none"
                      stroke="#0f766e"
                      strokeWidth={1.6}
                    />
                  </g>
                  <text
                    x={18}
                    y={(subTop + subBottom) / 2}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={600}
                    fill="#334155"
                    transform={`rotate(-90, 18, ${(subTop + subBottom) / 2})`}
                  >
                    {subplotData.label}
                  </text>
                </g>
              )}
            </svg>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Arraste horizontalmente sobre o gráfico para dar zoom na faixa de temperatura.</span>
            <span>Fundo branco vetorial pronto para publicação.</span>
          </div>
        </div>
      </section>
    );
  },
);
