import { scaleLinear, scaleLog } from 'd3-scale';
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
  formatLogTickSci,
  LabelPill,
  placeFloatingBox,
  placeSmartLabels,
  SciText,
  type GridPoint,
  type LegendCorner,
  type SmartLabelInput,
} from '../../core/plot/index.ts';
import type { RheologyResult } from '../../modules/rheology/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface RheologyPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: RheologyResult;
  isActive: boolean;
}

export type FlowPlotYMode = 'stress' | 'viscosity';
export type OscillatorySecondaryOverlay = 'none' | 'tan_delta' | 'complex_viscosity';

export interface RheologyPlotDisplayOptions {
  showGrid: boolean;
  flowYMode: FlowPlotYMode;
  logX: boolean;
  logY: boolean;
  showFitCurve: boolean;
  oscSecondaryOverlay: OscillatorySecondaryOverlay;
  showCrossoverMarker: boolean;
  showLvrMarker: boolean;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_RHEOLOGY_PLOT_OPTIONS: RheologyPlotDisplayOptions = {
  showGrid: true,
  flowYMode: 'stress',
  logX: true,
  logY: true,
  showFitCurve: true,
  oscSecondaryOverlay: 'none',
  showCrossoverMarker: true,
  showLvrMarker: true,
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface RheologyPlotSvgProps {
  series: readonly RheologyPlotSeriesEntry[];
  options: RheologyPlotDisplayOptions;
  onChangeOptions: (next: RheologyPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 440;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function fmtLinearTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (span < 0.2) return v.toFixed(3).replace('.', ',');
  if (span < 3) return v.toFixed(2).replace('.', ',');
  if (span < 30) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
}

function generateLogTicks(
  domain: [number, number],
  scale: (v: number) => number,
  minPixelGap: number,
): number[] {
  const [dMin, dMax] = domain;
  if (dMin <= 0 || dMax <= dMin) return [];
  const expMin = Math.floor(Math.log10(dMin));
  const expMax = Math.ceil(Math.log10(dMax));

  const powers: number[] = [];
  for (let e = expMin; e <= expMax; e += 1) {
    const val = 10 ** e;
    if (val >= dMin * (1 - 1e-9) && val <= dMax * (1 + 1e-9)) {
      powers.push(val);
    }
  }

  let candidates: number[] = powers;
  // Em zoom sub-década (menos de 2 potências de 10 visíveis), inclui multiplicadores 1, 2, 5
  if (powers.length < 3) {
    const dense: number[] = [];
    for (let e = expMin; e <= expMax; e += 1) {
      for (const mult of [1, 2, 5]) {
        const val = mult * 10 ** e;
        if (val >= dMin * (1 - 1e-9) && val <= dMax * (1 + 1e-9)) {
          dense.push(val);
        }
      }
    }
    if (dense.length > powers.length) {
      candidates = dense;
    }
  }

  if (candidates.length === 0) {
    return [dMin, dMax];
  }

  // Filtra ticks que ficariam muito próximos em pixels (anticolisão)
  const kept: number[] = [];
  let lastPos: number | null = null;
  for (const val of candidates) {
    const pos = scale(val);
    if (!Number.isFinite(pos)) continue;
    if (lastPos === null || Math.abs(pos - lastPos) >= minPixelGap) {
      kept.push(val);
      lastPos = pos;
    }
  }
  return kept.length > 0 ? kept : [dMin, dMax];
}

function buildPath(
  xs: readonly number[],
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  logX: boolean,
  logY: boolean,
): string {
  let d = '';
  let started = false;
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i];
    const y = ys[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      started = false;
      continue;
    }
    if ((logX && x <= 0) || (logY && y <= 0)) {
      started = false;
      continue;
    }
    const px = xScale(x);
    const py = yScale(y);
    if (!Number.isFinite(px) || !Number.isFinite(py)) {
      started = false;
      continue;
    }
    d += !started
      ? `M${px.toFixed(2)},${py.toFixed(2)}`
      : `L${px.toFixed(2)},${py.toFixed(2)}`;
    started = true;
  }
  return d;
}

function fmtSmart(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1000) return v.toFixed(0);
  if (abs >= 10) return v.toFixed(1).replace('.', ',');
  if (abs >= 0.1) return v.toFixed(2).replace('.', ',');
  return v.toExponential(1).replace('.', ',');
}

function truncateLabel(name: string, maxChars = 24): string {
  return name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
}

/**
 * Gráfico SVG interativo para os modos Fluxo e Oscilatório de Reologia.
 */
const FlowOscRheologyPlotSvg = forwardRef<SVGSVGElement, RheologyPlotSvgProps>(
  function FlowOscRheologyPlotSvg(
    { series, options, onChangeOptions, activeSampleName },
    ref,
  ) {
    const internalSvgRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(ref, () => internalSvgRef.current!, []);
    const clipId = useId();
    const [dragStartX, setDragStartX] = useState<number | null>(null);
    const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);

    const activeEntry = series.find((s) => s.isActive) ?? series[0] ?? null;
    const activeResult = activeEntry?.result ?? null;
    const mode = activeResult?.mode ?? 'flow';

    const osc = mode === 'oscillatory' ? activeResult?.oscillatory ?? null : null;
    const hasSecondaryAxis =
      mode === 'oscillatory' &&
      osc !== null &&
      ((options.oscSecondaryOverlay === 'tan_delta' && osc.tanDelta.length > 0) ||
        (options.oscSecondaryOverlay === 'complex_viscosity' &&
          osc.complexViscosityPaS !== null));

    const margin = {
      top: options.title.trim() ? 42 : 24,
      right: hasSecondaryAxis ? 68 : 26,
      bottom: 52,
      left: 70,
    };
    const plotLeft = margin.left;
    const plotRight = SVG_WIDTH - margin.right;
    const plotTop = margin.top;
    const plotBottom = SVG_HEIGHT - margin.bottom;
    const plotWidth = plotRight - plotLeft;
    const plotHeight = plotBottom - plotTop;

    const { xDomain, baseYDomain, xLabel, yLabel, effLogX, effLogY } = useMemo(() => {
      if (!activeResult) {
        return {
          xDomain: [0.1, 100] as [number, number],
          baseYDomain: [0.1, 100] as [number, number],
          xLabel: 'Taxa de cisalhamento γ̇ (s⁻¹)',
          yLabel: 'Tensão de cisalhamento τ (Pa)',
          effLogX: options.logX,
          effLogY: options.logY,
        };
      }

      let xMin = Infinity;
      let xMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;
      let xLbl = 'Taxa de cisalhamento γ̇ (s⁻¹)';
      let yLbl =
        options.flowYMode === 'viscosity'
          ? 'Viscosidade aparente η (Pa·s)'
          : 'Tensão de cisalhamento τ (Pa)';

      if (mode === 'flow') {
        const compat = series.filter((s) => s.result.mode === 'flow' && s.result.flow);
        for (const s of compat) {
          const fl = s.result.flow!;
          const ys =
            options.flowYMode === 'viscosity' ? fl.viscosityPaS : fl.shearStressPa;
          for (const x of fl.shearRate) {
            if (Number.isFinite(x) && (!options.logX || x > 0)) {
              if (x < xMin) xMin = x;
              if (x > xMax) xMax = x;
            }
          }
          for (const y of ys) {
            if (Number.isFinite(y) && (!options.logY || y > 0)) {
              if (y < yMin) yMin = y;
              if (y > yMax) yMax = y;
            }
          }
        }
      } else if (osc) {
        xLbl =
          osc.subtype === 'frequency_sweep'
            ? 'Frequência angular ω (rad/s)'
            : osc.xUnitLabel === '%'
              ? 'Deformação oscilatória γ (%)'
              : 'Tensão oscilatória τ (Pa)';
        yLbl = "Módulos G', G'' (Pa)";
        for (const x of osc.xValues) {
          if (Number.isFinite(x) && (!options.logX || x > 0)) {
            if (x < xMin) xMin = x;
            if (x > xMax) xMax = x;
          }
        }
        for (const y of [...osc.storageModulusPa, ...osc.lossModulusPa]) {
          if (Number.isFinite(y) && (!options.logY || y > 0)) {
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
          }
        }
      }

      const useLogX = options.logX && xMin > 0 && xMax > xMin;
      const useLogY = options.logY && yMin > 0 && yMax > yMin;

      if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) {
        xMin = useLogX ? 0.1 : 0;
        xMax = 100;
      }
      if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMax <= yMin) {
        yMin = useLogY ? 0.1 : 0;
        yMax = 100;
      }

      let autoXMin = xMin;
      let autoXMax = xMax;
      if (useLogX) {
        const logSpan = Math.max(0.2, Math.log10(xMax / xMin));
        autoXMin = 10 ** (Math.log10(xMin) - logSpan * 0.05);
        autoXMax = 10 ** (Math.log10(xMax) + logSpan * 0.05);
      } else {
        const pad = (xMax - xMin) * 0.04;
        autoXMin = Math.max(0, xMin - pad);
        autoXMax = xMax + pad;
      }

      let autoYMin = yMin;
      let autoYMax = yMax;
      if (useLogY) {
        const logSpan = Math.max(0.2, Math.log10(yMax / yMin));
        autoYMin = 10 ** (Math.log10(yMin) - logSpan * 0.08);
        autoYMax = 10 ** (Math.log10(yMax) + logSpan * 0.1);
      } else {
        const pad = (yMax - yMin) * 0.1;
        autoYMin = Math.max(0, yMin - pad);
        autoYMax = yMax + pad;
      }

      const finalXMin =
        options.axisLimits.xMin !== null && (!useLogX || options.axisLimits.xMin > 0)
          ? options.axisLimits.xMin
          : autoXMin;
      const finalXMax =
        options.axisLimits.xMax !== null && options.axisLimits.xMax > finalXMin
          ? options.axisLimits.xMax
          : autoXMax;
      const finalYMin =
        options.axisLimits.yMin !== null && (!useLogY || options.axisLimits.yMin > 0)
          ? options.axisLimits.yMin
          : autoYMin;
      const finalYMax =
        options.axisLimits.yMax !== null && options.axisLimits.yMax > finalYMin
          ? options.axisLimits.yMax
          : autoYMax;

      return {
        xDomain: [finalXMin, finalXMax] as [number, number],
        baseYDomain: [finalYMin, finalYMax] as [number, number],
        xLabel: xLbl,
        yLabel: yLbl,
        effLogX: useLogX,
        effLogY: useLogY,
      };
    }, [activeResult, mode, options.axisLimits, options.flowYMode, options.logX, options.logY, osc, series]);

    const xScale = useMemo(
      () =>
        effLogX
          ? scaleLog().domain(xDomain).range([plotLeft, plotRight])
          : scaleLinear().domain(xDomain).range([plotLeft, plotRight]),
      [effLogX, xDomain, plotLeft, plotRight],
    );

    // Escala secundária direita (tan δ ou |η*|) no modo oscilatório
    const secondaryAxis = useMemo(() => {
      if (!hasSecondaryAxis || !osc) return null;
      const vals =
        options.oscSecondaryOverlay === 'complex_viscosity'
          ? osc.complexViscosityPaS ?? []
          : osc.tanDelta;
      const positive = vals.filter((v) => Number.isFinite(v) && v > 0);
      if (positive.length === 0) return null;
      const minV = Math.min(...positive);
      const maxV = Math.max(...positive);
      const useLog = maxV / Math.max(minV, 1e-12) > 15;
      const domain: [number, number] = useLog
        ? [
            10 ** (Math.log10(minV) - 0.1),
            10 ** (Math.log10(maxV) + 0.1),
          ]
        : [Math.max(0, minV - (maxV - minV) * 0.1), maxV + (maxV - minV) * 0.15];
      const scale = useLog
        ? scaleLog().domain(domain).range([plotBottom, plotTop])
        : scaleLinear().domain(domain).range([plotBottom, plotTop]);
      const ticks = useLog
        ? generateLogTicks(domain, scale, 34)
        : scale.ticks(5);
      const label =
        options.oscSecondaryOverlay === 'complex_viscosity'
          ? 'Viscosidade complexa |η*| (Pa·s)'
          : 'Fator de perda tan δ';
      return { vals, domain, scale, ticks, useLog, label };
    }, [hasSecondaryAxis, options.oscSecondaryOverlay, osc, plotBottom, plotTop]);

    const xTicks = useMemo(
      () =>
        effLogX
          ? generateLogTicks(xDomain, xScale, 44)
          : xScale.ticks(7),
      [effLogX, xDomain, xScale],
    );

    const isZoomed =
      options.axisLimits.xMin !== null ||
      options.axisLimits.xMax !== null ||
      options.axisLimits.yMin !== null ||
      options.axisLimits.yMax !== null;

    const getSvgX = (e: MouseEvent<SVGSVGElement>): number => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return plotLeft;
      const raw = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
      return Math.max(plotLeft, Math.min(plotRight, raw));
    };

    const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
      if (e.button !== 0) return;
      const sx = getSvgX(e);
      setDragStartX(sx);
      setDragCurrentX(sx);
    };

    const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
      if (dragStartX === null) return;
      setDragCurrentX(getSvgX(e));
    };

    const handleMouseUp = () => {
      if (dragStartX !== null && dragCurrentX !== null) {
        const px1 = Math.min(dragStartX, dragCurrentX);
        const px2 = Math.max(dragStartX, dragCurrentX);
        if (px2 - px1 >= 14) {
          const x1 = xScale.invert(px1);
          const x2 = xScale.invert(px2);
          if (Number.isFinite(x1) && Number.isFinite(x2) && x2 > x1) {
            onChangeOptions({
              ...options,
              axisLimits: { ...options.axisLimits, xMin: x1, xMax: x2 },
            });
          }
        }
      }
      setDragStartX(null);
      setDragCurrentX(null);
    };

    const handleResetZoom = () => {
      onChangeOptions({
        ...options,
        axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
      });
    };

    const handleQuickSvg = () => {
      if (!internalSvgRef.current) return;
      const base = sanitizeFileNameBase(activeSampleName ?? 'reologia', mode);
      exportSvgFile(internalSvgRef.current, {
        widthMm: 150,
        heightMm: 100,
        fileName: `${base}.svg`,
      });
    };

    const handleQuickPng = (dpi: 300 | 600) => {
      if (!internalSvgRef.current) return;
      const base = sanitizeFileNameBase(activeSampleName ?? 'reologia', mode);
      void exportPngFile(internalSvgRef.current, {
        widthMm: 150,
        heightMm: 100,
        dpi,
        fileName: `${base}_${dpi}dpi.png`,
      });
    };

    // Itens de legenda limpa
    const legendItems = useMemo(() => {
      if (mode === 'flow') {
        const compat = series.filter((s) => s.result.mode === 'flow' && s.result.flow);
        return compat.map((s) => ({
          id: s.id,
          label: truncateLabel(s.name, 26),
          color: s.color,
          dashed: false,
          marker: 'circle' as const,
        }));
      }
      const items: Array<{
        id: string;
        label: string;
        color: string;
        dashed: boolean;
        marker: 'circle' | 'square' | 'line';
      }> = [
        { id: 'gp', label: "G' (Armazenamento)", color: '#1D4ED8', dashed: false, marker: 'circle' },
        { id: 'gpp', label: "G'' (Perda)", color: '#DC2626', dashed: true, marker: 'square' },
      ];
      if (hasSecondaryAxis) {
        items.push({
          id: 'sec',
          label:
            options.oscSecondaryOverlay === 'complex_viscosity'
              ? '|η*| (eixo dir.)'
              : 'tan δ (eixo dir.)',
          color: '#059669',
          dashed: true,
          marker: 'line',
        });
      }
      return items;
    }, [hasSecondaryAxis, mode, options.oscSecondaryOverlay, series]);

    // Motor compartilhado de ocupação 2D com headroom automático em modo linear
    const { yDomain, yScale, plotLayout } = useMemo(() => {
      const makeYScale = (dom: [number, number]) =>
        effLogY
          ? scaleLog().domain(dom).range([plotBottom, plotTop])
          : scaleLinear().domain(dom).range([plotBottom, plotTop]);

      const runLayout = (currentYScale: (v: number) => number) => {
        const grid = createOccupancyGrid(plotWidth, plotHeight, 4);

        const toLocalPoints = (
          xs: readonly number[],
          ys: readonly number[],
          yMap: (v: number) => number,
          useLogY: boolean,
        ): GridPoint[] => {
          const pts: GridPoint[] = [];
          for (let i = 0; i < xs.length; i += 1) {
            const x = xs[i];
            const y = ys[i];
            if (
              !Number.isFinite(x) ||
              !Number.isFinite(y) ||
              (effLogX && x <= 0) ||
              (useLogY && y <= 0)
            ) {
              pts.push({ x: Number.NaN, y: Number.NaN });
              continue;
            }
            pts.push({ x: xScale(x) - plotLeft, y: yMap(y) - plotTop });
          }
          return pts;
        };

        // 1. Rasteriza todas as curvas, ajustes e marcadores visíveis na grade
        if (mode === 'flow') {
          const compat = series.filter((s) => s.result.mode === 'flow' && s.result.flow);
          for (const s of compat) {
            const fl = s.result.flow!;
            const ys =
              options.flowYMode === 'viscosity' ? fl.viscosityPaS : fl.shearStressPa;
            const dataPts = toLocalPoints(fl.shearRate, ys, currentYScale, effLogY);
            grid.markPolyline(dataPts, 100, 4);
            for (const pt of dataPts) {
              if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
                grid.markPoint(pt.x, pt.y, 5, 120);
              }
            }
            const sel = fl.selectedModel;
            if (options.showFitCurve && sel.valid) {
              const fitYs =
                options.flowYMode === 'viscosity'
                  ? sel.curveViscosityPaS
                  : sel.curveStressPa;
              const fitPts = toLocalPoints(sel.curveShearRate, fitYs, currentYScale, effLogY);
              grid.markPolyline(fitPts, 100, 3);
            }
          }
        } else if (osc) {
          const gpPts = toLocalPoints(osc.xValues, osc.storageModulusPa, currentYScale, effLogY);
          const gppPts = toLocalPoints(osc.xValues, osc.lossModulusPa, currentYScale, effLogY);
          grid.markPolyline(gpPts, 100, 4);
          grid.markPolyline(gppPts, 100, 4);
          for (const pt of gpPts) {
            if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
              grid.markPoint(pt.x, pt.y, 4.5, 120);
            }
          }
          for (const pt of gppPts) {
            if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
              grid.markPoint(pt.x, pt.y, 4.5, 120);
            }
          }
          if (secondaryAxis) {
            const secPts = toLocalPoints(
              osc.xValues,
              secondaryAxis.vals,
              secondaryAxis.scale,
              secondaryAxis.useLog,
            );
            grid.markPolyline(secPts, 100, 3);
          }
          if (options.showLvrMarker && osc.lvr) {
            const lvrLocalX = xScale(osc.lvr.lvrLimitX) - plotLeft;
            if (Number.isFinite(lvrLocalX) && lvrLocalX >= 0 && lvrLocalX <= plotWidth) {
              grid.markPolyline(
                [
                  { x: lvrLocalX, y: 0 },
                  { x: lvrLocalX, y: plotHeight },
                ],
                60,
                2,
              );
            }
          }
          if (options.showCrossoverMarker && osc.crossover) {
            const cx = xScale(osc.crossover.xValue) - plotLeft;
            const cy = currentYScale(osc.crossover.modulusPa) - plotTop;
            if (Number.isFinite(cx) && Number.isFinite(cy)) {
              grid.markPoint(cx, cy, 8, 150);
            }
          }
        }

        // 2. Posiciona legenda adaptativamente via placeFloatingBox
        const legendW =
          legendItems.length > 0
            ? Math.min(
                plotWidth - 20,
                Math.max(
                  148,
                  ...legendItems.map((it) => estimateLabelWidth(it.label, 10.5) + 34),
                ),
              )
            : 0;
        const legendH = legendItems.length > 0 ? legendItems.length * 18 + 10 : 0;
        const legendOrder: LegendCorner[] =
          mode === 'flow' && options.flowYMode === 'viscosity'
            ? ['top-right', 'bottom-left', 'top-left', 'bottom-right', 'top-center', 'bottom-center']
            : ['top-left', 'bottom-left', 'top-right', 'bottom-right', 'top-center', 'bottom-center'];

        const legendBox =
          legendItems.length > 0
            ? placeFloatingBox(
                grid,
                { width: legendW, height: legendH },
                { width: plotWidth, height: plotHeight },
                { preferredOrder: legendOrder, margin: 10 },
              )
            : null;

        // 3. Posiciona caixa de R² do modelo ativo (modo fluxo) sem colidir com legenda ou curva
        const r2Text =
          mode === 'flow' &&
          activeResult?.flow &&
          options.showFitCurve &&
          activeResult.flow.selectedModel.valid
            ? `${activeResult.flow.selectedModel.name} · R² = ${activeResult.flow.selectedModel.r2
                .toFixed(4)
                .replace('.', ',')}`
            : null;
        const r2Box = r2Text
          ? placeFloatingBox(
              grid,
              {
                width: Math.min(plotWidth - 20, estimateLabelWidth(r2Text, 10.5) + 18),
                height: 26,
              },
              { width: plotWidth, height: plotHeight },
              {
                preferredOrder:
                  options.flowYMode === 'viscosity'
                    ? ['bottom-left', 'bottom-right', 'top-left', 'top-right', 'bottom-center', 'top-center']
                    : ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'bottom-center', 'top-center'],
                margin: 10,
              },
            )
          : null;

        // 4. Posiciona TODOS os rótulos oscilatórios (Crossover + LVR) juntos em uma única passada
        const labelInputs: SmartLabelInput[] = [];
        const labelColors = new Map<string, string>();
        let crossMarker: { x: number; y: number } | null = null;
        let lvrLineX: number | null = null;

        if (mode === 'oscillatory' && osc) {
          if (options.showCrossoverMarker && osc.crossover) {
            const cx = xScale(osc.crossover.xValue) - plotLeft;
            const cy = currentYScale(osc.crossover.modulusPa) - plotTop;
            if (
              Number.isFinite(cx) &&
              Number.isFinite(cy) &&
              cx >= 0 &&
              cx <= plotWidth &&
              cy >= 0 &&
              cy <= plotHeight
            ) {
              crossMarker = { x: cx + plotLeft, y: cy + plotTop };
              const crossText =
                osc.subtype === 'frequency_sweep'
                  ? `Crossover: ω_c = ${fmtSmart(osc.crossover.xValue)} rad/s`
                  : `Fluxo: ${osc.xUnitLabel === '%' ? 'γ_c' : 'τ_c'} = ${fmtSmart(osc.crossover.xValue)} ${osc.xUnitLabel}`;
              labelInputs.push({
                id: 'crossover',
                text: crossText,
                anchorX: cx,
                anchorY: cy,
                priority: 10,
                fontSize: 10.5,
                preferredSide: 'top',
                maxOffsetPx: secondaryAxis ? 90 : 60,
              });
              labelColors.set('crossover', '#0F172A');
            }
          }

          if (options.showLvrMarker && osc.lvr) {
            const lx = xScale(osc.lvr.lvrLimitX) - plotLeft;
            if (Number.isFinite(lx) && lx >= 0 && lx <= plotWidth) {
              lvrLineX = lx + plotLeft;
              let anchorY = 26;
              if (osc.xValues.length > 0) {
                let bestIdx = 0;
                let bestDist = Infinity;
                for (let i = 0; i < osc.xValues.length; i += 1) {
                  const d = Math.abs(osc.xValues[i] - osc.lvr.lvrLimitX);
                  if (d < bestDist) {
                    bestDist = d;
                    bestIdx = i;
                  }
                }
                const gpVal = osc.storageModulusPa[bestIdx];
                if (Number.isFinite(gpVal) && (!effLogY || gpVal > 0)) {
                  const py = currentYScale(gpVal) - plotTop;
                  if (Number.isFinite(py)) {
                    anchorY = Math.max(18, Math.min(plotHeight - 18, py));
                  }
                }
              }
              labelInputs.push({
                id: 'lvr',
                text: `LVR (${fmtSmart(osc.lvr.lvrLimitX)} ${osc.xUnitLabel})`,
                anchorX: lx,
                anchorY,
                priority: 8,
                fontSize: 10.5,
                preferredSide: 'top',
              });
              labelColors.set('lvr', '#6D28D9');
            }
          }
        }

        const smartLabels = placeSmartLabels(
          grid,
          labelInputs,
          { width: plotWidth, height: plotHeight },
          { margin: 8 },
        );

        return {
          legendBox,
          r2Box,
          r2Text,
          crossMarker,
          lvrLineX,
          smartLabels,
          labelColors,
        };
      };

      let resolvedYDomain: [number, number] = baseYDomain;
      let resolvedYScale = makeYScale(resolvedYDomain);
      let layout = runLayout(resolvedYScale);

      // Em escala linear sem limite superior manual, expande o topo em +18% quando todos os cantos colidem
      if (
        !effLogY &&
        options.axisLimits.yMax === null &&
        layout.legendBox?.needsHeadroom
      ) {
        const span = Math.max(1e-9, resolvedYDomain[1] - resolvedYDomain[0]);
        resolvedYDomain = [resolvedYDomain[0], resolvedYDomain[0] + span * 1.18];
        resolvedYScale = makeYScale(resolvedYDomain);
        layout = runLayout(resolvedYScale);
      }

      return {
        yDomain: resolvedYDomain,
        yScale: resolvedYScale,
        plotLayout: layout,
      };
    }, [
      activeResult,
      baseYDomain,
      effLogX,
      effLogY,
      legendItems,
      mode,
      options.axisLimits.yMax,
      options.flowYMode,
      options.showCrossoverMarker,
      options.showFitCurve,
      options.showLvrMarker,
      osc,
      plotBottom,
      plotHeight,
      plotLeft,
      plotTop,
      plotWidth,
      secondaryAxis,
      series,
      xScale,
    ]);

    const yTicks = useMemo(
      () =>
        effLogY
          ? generateLogTicks(yDomain, yScale, 32)
          : yScale.ticks(6),
      [effLogY, yDomain, yScale],
    );

    return (
      <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Toolbar superior do gráfico */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div className="flex flex-wrap items-center gap-1.5">
            {mode === 'flow' ? (
              <>
                <div className="inline-flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        flowYMode: 'stress',
                        axisLimits: { ...options.axisLimits, yMin: null, yMax: null },
                      })
                    }
                    className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                      options.flowYMode === 'stress'
                        ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    Tensão τ vs γ̇
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        flowYMode: 'viscosity',
                        axisLimits: { ...options.axisLimits, yMin: null, yMax: null },
                      })
                    }
                    className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                      options.flowYMode === 'viscosity'
                        ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    Viscosidade η vs γ̇
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      showFitCurve: !options.showFitCurve,
                    })
                  }
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    options.showFitCurve
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                  }`}
                >
                  Curva de ajuste
                </button>
              </>
            ) : (
              <>
                <div className="inline-flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({ ...options, oscSecondaryOverlay: 'none' })
                    }
                    className={`px-2 py-1 text-xs font-medium transition-colors ${
                      options.oscSecondaryOverlay === 'none'
                        ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    G′ e G″
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        oscSecondaryOverlay: 'tan_delta',
                      })
                    }
                    className={`px-2 py-1 text-xs font-medium transition-colors ${
                      options.oscSecondaryOverlay === 'tan_delta'
                        ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    + tan δ
                  </button>
                  {osc?.complexViscosityPaS && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeOptions({
                          ...options,
                          oscSecondaryOverlay: 'complex_viscosity',
                        })
                      }
                      className={`px-2 py-1 text-xs font-medium transition-colors ${
                        options.oscSecondaryOverlay === 'complex_viscosity'
                          ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      + |η*|
                    </button>
                  )}
                </div>
              </>
            )}

            {/* Toggles Log X / Log Y */}
            <button
              type="button"
              onClick={() =>
                onChangeOptions({
                  ...options,
                  logX: !options.logX,
                  axisLimits: { ...options.axisLimits, xMin: null, xMax: null },
                })
              }
              className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                options.logX
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
              }`}
            >
              Log X
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeOptions({
                  ...options,
                  logY: !options.logY,
                  axisLimits: { ...options.axisLimits, yMin: null, yMax: null },
                })
              }
              className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                options.logY
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
              }`}
            >
              Log Y
            </button>

            {isZoomed && (
              <button
                type="button"
                onClick={handleResetZoom}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Resetar zoom
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleQuickSvg}
              title="Baixar SVG vetorial"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              SVG
            </button>
            <button
              type="button"
              onClick={() => handleQuickPng(300)}
              title="Baixar PNG 300 DPI"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              PNG 300
            </button>
            <button
              type="button"
              onClick={() => handleQuickPng(600)}
              title="Baixar PNG 600 DPI (Publicação)"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              600 DPI
            </button>
          </div>
        </div>

        {/* Folha vetorial branca */}
        <div className="p-3 sm:p-4">
          <div className="overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
            <svg
              ref={internalSvgRef}
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              width="100%"
              role="img"
              aria-label={`Gráfico de Reologia — ${activeSampleName ?? ''}`}
              className="block select-none bg-white"
              style={{ fontFamily: FONT_FAMILY, cursor: 'crosshair' }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              <rect
                data-export-bg="true"
                x={0}
                y={0}
                width={SVG_WIDTH}
                height={SVG_HEIGHT}
                fill="#FFFFFF"
              />

              <defs>
                <clipPath id={clipId}>
                  <rect
                    x={plotLeft}
                    y={plotTop}
                    width={plotWidth}
                    height={plotHeight}
                  />
                </clipPath>
              </defs>

              {/* Título */}
              {options.title.trim() && (
                <SciText
                  text={options.title}
                  x={SVG_WIDTH / 2}
                  y={24}
                  textAnchor="middle"
                  fontSize={14}
                  fontWeight={700}
                  fill="#0F172A"
                />
              )}

              {/* Grade */}
              {options.showGrid && (
                <g stroke="#E2E8F0" strokeWidth={0.8} strokeDasharray="3,3">
                  {xTicks.map((t, i) => {
                    const px = xScale(t);
                    return (
                      <line
                        key={`gx-${i}`}
                        x1={px}
                        x2={px}
                        y1={plotTop}
                        y2={plotBottom}
                      />
                    );
                  })}
                  {yTicks.map((t, i) => {
                    const py = yScale(t);
                    return (
                      <line
                        key={`gy-${i}`}
                        x1={plotLeft}
                        x2={plotRight}
                        y1={py}
                        y2={py}
                      />
                    );
                  })}
                </g>
              )}

              {/* Moldura dos eixos */}
              <rect
                x={plotLeft}
                y={plotTop}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#1E293B"
                strokeWidth={1.2}
              />

              {/* Conteúdo principal recortado */}
              <g clipPath={`url(#${clipId})`}>
                {mode === 'flow' &&
                  series
                    .filter((s) => s.result.mode === 'flow' && s.result.flow)
                    .map((s) => {
                      const fl = s.result.flow!;
                      const ys =
                        options.flowYMode === 'viscosity'
                          ? fl.viscosityPaS
                          : fl.shearStressPa;
                      const sel = fl.selectedModel;
                      const fitYs =
                        options.flowYMode === 'viscosity'
                          ? sel.curveViscosityPaS
                          : sel.curveStressPa;
                      const fitPath =
                        options.showFitCurve && sel.valid
                          ? buildPath(
                              sel.curveShearRate,
                              fitYs,
                              xScale,
                              yScale,
                              effLogX,
                              effLogY,
                            )
                          : '';

                      return (
                        <g key={s.id} opacity={s.isActive ? 1 : 0.65}>
                          {fitPath && (
                            <path
                              d={fitPath}
                              fill="none"
                              stroke={s.color}
                              strokeWidth={s.isActive ? 2.2 : 1.6}
                            />
                          )}
                          {fl.shearRate.map((gx, idx) => {
                            const yv = ys[idx];
                            if (
                              !Number.isFinite(gx) ||
                              !Number.isFinite(yv) ||
                              (effLogX && gx <= 0) ||
                              (effLogY && yv <= 0)
                            ) {
                              return null;
                            }
                            const px = xScale(gx);
                            const py = yScale(yv);
                            return (
                              <circle
                                key={`pt-${s.id}-${idx}`}
                                cx={px}
                                cy={py}
                                r={s.isActive ? 3.5 : 2.8}
                                fill="#FFFFFF"
                                stroke={s.color}
                                strokeWidth={1.6}
                              />
                            );
                          })}
                        </g>
                      );
                    })}

                {mode === 'oscillatory' && osc && (
                  <g>
                    {/* Linha vertical LVR */}
                    {plotLayout.lvrLineX !== null && (
                      <line
                        x1={plotLayout.lvrLineX}
                        x2={plotLayout.lvrLineX}
                        y1={plotTop}
                        y2={plotBottom}
                        stroke="#7C3AED"
                        strokeWidth={1.4}
                        strokeDasharray="5,4"
                      />
                    )}

                    {/* Curva secundária (tan δ ou |η*|) */}
                    {secondaryAxis && (
                      <path
                        d={buildPath(
                          osc.xValues,
                          secondaryAxis.vals,
                          xScale,
                          secondaryAxis.scale,
                          effLogX,
                          secondaryAxis.useLog,
                        )}
                        fill="none"
                        stroke="#059669"
                        strokeWidth={1.6}
                        strokeDasharray="3,3"
                      />
                    )}

                    {/* G' (Armazenamento) — linha sólida azul */}
                    <path
                      d={buildPath(
                        osc.xValues,
                        osc.storageModulusPa,
                        xScale,
                        yScale,
                        effLogX,
                        effLogY,
                      )}
                      fill="none"
                      stroke="#1D4ED8"
                      strokeWidth={2.2}
                    />
                    {osc.xValues.map((xv, i) => {
                      const gp = osc.storageModulusPa[i];
                      if ((effLogX && xv <= 0) || (effLogY && gp <= 0)) return null;
                      return (
                        <circle
                          key={`gp-${i}`}
                          cx={xScale(xv)}
                          cy={yScale(gp)}
                          r={3.2}
                          fill="#1D4ED8"
                        />
                      );
                    })}

                    {/* G'' (Perda) — linha tracejada vermelha */}
                    <path
                      d={buildPath(
                        osc.xValues,
                        osc.lossModulusPa,
                        xScale,
                        yScale,
                        effLogX,
                        effLogY,
                      )}
                      fill="none"
                      stroke="#DC2626"
                      strokeWidth={2.0}
                      strokeDasharray="6,4"
                    />
                    {osc.xValues.map((xv, i) => {
                      const gpp = osc.lossModulusPa[i];
                      if ((effLogX && xv <= 0) || (effLogY && gpp <= 0)) return null;
                      return (
                        <rect
                          key={`gpp-${i}`}
                          x={xScale(xv) - 2.8}
                          y={yScale(gpp) - 2.8}
                          width={5.6}
                          height={5.6}
                          fill="#FFFFFF"
                          stroke="#DC2626"
                          strokeWidth={1.5}
                        />
                      );
                    })}

                    {/* Marcador de Crossover (ponto no clip das curvas) */}
                    {plotLayout.crossMarker && (
                      <circle
                        cx={plotLayout.crossMarker.x}
                        cy={plotLayout.crossMarker.y}
                        r={6}
                        fill="#FEF08A"
                        stroke="#0F172A"
                        strokeWidth={1.8}
                      />
                    )}
                  </g>
                )}

                {/* Caixa de seleção de zoom */}
                {dragStartX !== null && dragCurrentX !== null && (
                  <rect
                    x={Math.min(dragStartX, dragCurrentX)}
                    y={plotTop}
                    width={Math.abs(dragCurrentX - dragStartX)}
                    height={plotHeight}
                    fill="#3B82F6"
                    fillOpacity={0.14}
                    stroke="#2563EB"
                    strokeWidth={1}
                    strokeDasharray="4,2"
                  />
                )}
              </g>

              {/* Ticks e rótulos do eixo X */}
              <g>
                {xTicks.map((t, i) => {
                  const px = xScale(t);
                  const txt = effLogX
                    ? formatLogTickSci(t)
                    : fmtLinearTick(t, xDomain[1] - xDomain[0]);
                  return (
                    <g key={`tx-${i}`} transform={`translate(${px}, ${plotBottom})`}>
                      <line y1={0} y2={5} stroke="#1E293B" strokeWidth={1.1} />
                      <text
                        y={18}
                        textAnchor="middle"
                        fontSize={11}
                        fill="#334155"
                      >
                        {txt}
                      </text>
                    </g>
                  );
                })}
                <text
                  x={(plotLeft + plotRight) / 2}
                  y={SVG_HEIGHT - 12}
                  textAnchor="middle"
                  fontSize={12.5}
                  fontWeight={600}
                  fill="#0F172A"
                >
                  {xLabel}
                </text>
              </g>

              {/* Ticks e rótulos do eixo Y esquerdo */}
              <g>
                {yTicks.map((t, i) => {
                  const py = yScale(t);
                  const txt = effLogY
                    ? formatLogTickSci(t)
                    : fmtLinearTick(t, yDomain[1] - yDomain[0]);
                  return (
                    <g key={`ty-${i}`} transform={`translate(${plotLeft}, ${py})`}>
                      <line x1={-5} x2={0} stroke="#1E293B" strokeWidth={1.1} />
                      <text
                        x={-8}
                        dy="0.35em"
                        textAnchor="end"
                        fontSize={11}
                        fill="#334155"
                      >
                        {txt}
                      </text>
                    </g>
                  );
                })}
                <text
                  transform={`translate(18, ${(plotTop + plotBottom) / 2}) rotate(-90)`}
                  textAnchor="middle"
                  fontSize={12.5}
                  fontWeight={600}
                  fill="#0F172A"
                >
                  {yLabel}
                </text>
              </g>

              {/* Eixo Y secundário direito (tan δ ou |η*|) */}
              {secondaryAxis && (
                <g>
                  {secondaryAxis.ticks.map((t, i) => {
                    const py = secondaryAxis.scale(t);
                    const txt = secondaryAxis.useLog
                      ? formatLogTickSci(t)
                      : fmtLinearTick(
                          t,
                          secondaryAxis.domain[1] - secondaryAxis.domain[0],
                        );
                    return (
                      <g key={`ty2-${i}`} transform={`translate(${plotRight}, ${py})`}>
                        <line x1={0} x2={5} stroke="#059669" strokeWidth={1.1} />
                        <text
                          x={8}
                          dy="0.35em"
                          textAnchor="start"
                          fontSize={10.5}
                          fill="#047857"
                        >
                          {txt}
                        </text>
                      </g>
                    );
                  })}
                  <text
                    transform={`translate(${SVG_WIDTH - 14}, ${(plotTop + plotBottom) / 2}) rotate(90)`}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={600}
                    fill="#047857"
                  >
                    {secondaryAxis.label}
                  </text>
                </g>
              )}

              {/* Camada de anotações (Crossover e LVR) fora do clipPath das curvas */}
              {plotLayout.smartLabels.length > 0 && (
                <g transform={`translate(${plotLeft}, ${plotTop})`}>
                  {plotLayout.smartLabels.map((lbl) => {
                    const color = plotLayout.labelColors.get(lbl.id) ?? '#0F172A';
                    return (
                      <g key={`ann-${lbl.id}`}>
                        {lbl.leaderLine && (
                          <line
                            x1={lbl.leaderLine.x1}
                            y1={lbl.leaderLine.y1}
                            x2={lbl.leaderLine.x2}
                            y2={lbl.leaderLine.y2}
                            stroke={color}
                            strokeWidth={1}
                            strokeDasharray="3,2"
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
                          fontSize={10.5}
                          fontWeight={600}
                          fill={color}
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Legenda adaptativa fora do clipPath */}
              {plotLayout.legendBox && legendItems.length > 0 && (
                <g
                  transform={`translate(${plotLeft + plotLayout.legendBox.x}, ${plotTop + plotLayout.legendBox.y})`}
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
                    strokeWidth={0.9}
                  />
                  {legendItems.map((item, idx) => {
                    const y = 14 + idx * 18;
                    return (
                      <g key={item.id} transform={`translate(8, ${y})`}>
                        <line
                          x1={0}
                          x2={18}
                          y1={0}
                          y2={0}
                          stroke={item.color}
                          strokeWidth={2}
                          strokeDasharray={item.dashed ? '4,3' : undefined}
                        />
                        {item.marker === 'circle' && (
                          <circle cx={9} cy={0} r={2.8} fill={item.color} />
                        )}
                        {item.marker === 'square' && (
                          <rect
                            x={6.5}
                            y={-2.5}
                            width={5}
                            height={5}
                            fill="#FFFFFF"
                            stroke={item.color}
                            strokeWidth={1.4}
                          />
                        )}
                        <SciText
                          text={item.label}
                          x={24}
                          dy="0.34em"
                          fontSize={10.5}
                          fontWeight={500}
                          fill="#0F172A"
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Caixa adaptativa com R² do modelo ativo em modo fluxo */}
              {plotLayout.r2Box && plotLayout.r2Text && (
                <g
                  transform={`translate(${plotLeft + plotLayout.r2Box.x}, ${plotTop + plotLayout.r2Box.y})`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={plotLayout.r2Box.width}
                    height={plotLayout.r2Box.height}
                    rx={4}
                    fill="#F8FAFC"
                    fillOpacity={0.93}
                    stroke="#CBD5E1"
                    strokeWidth={0.85}
                  />
                  <SciText
                    text={plotLayout.r2Text}
                    x={8}
                    y={16.5}
                    fontSize={10.5}
                    fontWeight={600}
                    fill="#1E293B"
                  />
                </g>
              )}
            </svg>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300">
              Prévia fiel à exportação vetorial
            </span>
            <span>
              Arraste horizontalmente sobre o gráfico para dar zoom em X.
            </span>
          </div>
        </div>
      </section>
    );
  },
);

/**
 * Gráfico SVG interativo padrão publicação para o módulo de Reologia
 * (Fluxo e Oscilatório).
 */
export const RheologyPlotSvg = forwardRef<SVGSVGElement, RheologyPlotSvgProps>(
  function RheologyPlotSvg(props, ref) {
    return <FlowOscRheologyPlotSvg ref={ref} {...props} />;
  },
);
