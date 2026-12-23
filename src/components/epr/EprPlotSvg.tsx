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
  type LegendCorner,
  type SmartLabelInput,
} from '../../core/plot/index.ts';
import type { EprResult } from '../../modules/epr/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface EprPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: EprResult;
  isActive: boolean;
}

export type EprPlotViewMode = 'derivative' | 'absorption' | 'dual';
export type EprPlotXAxisMode = 'field_mT' | 'field_G' | 'g_factor';

export interface EprPlotDisplayOptions {
  viewMode: EprPlotViewMode;
  xAxisMode: EprPlotXAxisMode;
  showFitCurve: boolean;
  showB0Markers: boolean;
  stackedMode: boolean;
  showGrid: boolean;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_EPR_PLOT_OPTIONS: EprPlotDisplayOptions = {
  viewMode: 'derivative',
  xAxisMode: 'field_mT',
  showFitCurve: true,
  showB0Markers: true,
  stackedMode: false,
  showGrid: true,
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface EprPlotSvgProps {
  series: readonly EprPlotSeriesEntry[];
  options: EprPlotDisplayOptions;
  onChangeOptions: (next: EprPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 440;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";
const ABSORPTION_COLOR = '#0f766e'; // Teal científico para eixo secundário de absorção
const FIT_COLOR = '#dc2626'; // Vermelho vivo para curva de ajuste

function fmtTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e5 || (abs > 0 && abs < 1e-3)) {
    return v.toExponential(1).replace('.', ',');
  }
  if (span < 0.05) return v.toFixed(4).replace('.', ',');
  if (span < 0.5) return v.toFixed(3).replace('.', ',');
  if (span < 5) return v.toFixed(2).replace('.', ',');
  if (span < 50) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
}

function fmtPt(v: number, dec: number): string {
  return v.toFixed(dec).replace('.', ',');
}

function truncateLabel(name: string, maxChars = 22): string {
  return name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
}

function getXArray(
  result: EprResult,
  xAxisMode: EprPlotXAxisMode,
): Array<number | null> {
  if (xAxisMode === 'field_G') return result.fieldG;
  if (xAxisMode === 'g_factor') return result.gAxis;
  return result.fieldMt;
}

function getXForLine(
  b0Mt: number,
  gFactor: number | null,
  xAxisMode: EprPlotXAxisMode,
): number | null {
  if (xAxisMode === 'field_G') return b0Mt * 10;
  if (xAxisMode === 'g_factor') return gFactor;
  return b0Mt;
}

function buildPath(
  xs: ReadonlyArray<number | null>,
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  yOffset = 0,
): string {
  let d = '';
  let started = false;
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i += 1) {
    const x = xs[i];
    const y = ys[i];
    if (x === null || !Number.isFinite(x) || !Number.isFinite(y)) {
      started = false;
      continue;
    }
    const px = xScale(x);
    const py = yScale(y + yOffset);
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

function toGridPoints(
  xs: ReadonlyArray<number | null>,
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  plotLeft: number,
  plotTop: number,
  yOffset = 0,
): GridPoint[] {
  const pts: GridPoint[] = [];
  const len = Math.min(xs.length, ys.length);
  // Subamostragem leve apenas se série for muito densa (> 600 pontos) mantendo fidelidade visual
  const step = len > 600 ? Math.ceil(len / 600) : 1;
  for (let i = 0; i < len; i += step) {
    const x = xs[i];
    const y = ys[i];
    if (x === null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    pts.push({
      x: xScale(x) - plotLeft,
      y: yScale(y + yOffset) - plotTop,
    });
  }
  return pts;
}

/**
 * Gráfico SVG padrão publicação para CW-EPR / RPE integrado ao motor `src/core/plot/`
 * (`createOccupancyGrid`, `placeFloatingBox`, `placeSmartLabels`, `SciText`, `LabelPill`).
 */
export const EprPlotSvg = forwardRef<SVGSVGElement, EprPlotSvgProps>(
  function EprPlotSvg(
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
    const isMultiSeries = series.length >= 2;
    const effectiveStacked = isMultiSeries && options.stackedMode && options.viewMode !== 'dual';
    const hasSecondaryAxis = options.viewMode === 'dual' && activeResult !== null;

    const margin = {
      top: options.title.trim() ? 42 : 24,
      right: hasSecondaryAxis ? 74 : 28,
      bottom: 52,
      left: 72,
    };
    const plotLeft = margin.left;
    const plotRight = SVG_WIDTH - margin.right;
    const plotTop = margin.top;
    const plotBottom = SVG_HEIGHT - margin.bottom;
    const plotWidth = plotRight - plotLeft;
    const plotHeight = plotBottom - plotTop;

    // 1. Calcula offsets de empilhamento (se modo empilhado estiver ativo)
    const stackOffsets = useMemo(() => {
      if (!effectiveStacked) return series.map(() => 0);
      const offsets: number[] = [];
      let accum = 0;
      for (let i = 0; i < series.length; i += 1) {
        const yArr =
          options.viewMode === 'absorption'
            ? series[i].result.integration.absorption
            : series[i].result.derivativeCorrected;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const v of yArr) {
          if (Number.isFinite(v)) {
            if (v < minY) minY = v;
            if (v > maxY) maxY = v;
          }
        }
        const span = Number.isFinite(maxY - minY) && maxY > minY ? maxY - minY : 1;
        offsets.push(accum);
        accum += span * 1.15;
      }
      return offsets;
    }, [effectiveStacked, series, options.viewMode]);

    // 2. Domínios X, Y primário e Y secundário
    const { xDomain, baseYDomain, secYDomain, xLabel, yLabel } = useMemo(() => {
      const xLbl =
        options.xAxisMode === 'field_G'
          ? 'Campo Magnético B (G)'
          : options.xAxisMode === 'g_factor'
            ? 'Fator g (decrescente ←→ B crescente)'
            : 'Campo Magnético B (mT)';
      const yLbl =
        options.viewMode === 'absorption'
          ? "Absorção χ'' (u.a.)"
          : "Intensidade dχ''/dB (u.a.)";

      if (series.length === 0) {
        return {
          xDomain: [330, 350] as [number, number],
          baseYDomain: [-1, 1] as [number, number],
          secYDomain: [0, 1] as [number, number],
          xLabel: xLbl,
          yLabel: yLbl,
        };
      }

      let xMin = Infinity;
      let xMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;

      series.forEach((entry, sIdx) => {
        const xs = getXArray(entry.result, options.xAxisMode);
        const ys =
          options.viewMode === 'absorption'
            ? entry.result.integration.absorption
            : entry.result.derivativeCorrected;
        const off = stackOffsets[sIdx] ?? 0;

        for (let i = 0; i < xs.length; i += 1) {
          const x = xs[i];
          const y = ys[i];
          if (x !== null && Number.isFinite(x)) {
            if (x < xMin) xMin = x;
            if (x > xMax) xMax = x;
          }
          if (Number.isFinite(y)) {
            const yVal = y + off;
            if (yVal < yMin) yMin = yVal;
            if (yVal > yMax) yMax = yVal;
          }
        }

        if (
          options.showFitCurve &&
          options.viewMode !== 'absorption' &&
          entry.isActive &&
          entry.result.lineshapeFit
        ) {
          for (const fy of entry.result.lineshapeFit.fittedCurve) {
            if (Number.isFinite(fy)) {
              const v = fy + off;
              if (v < yMin) yMin = v;
              if (v > yMax) yMax = v;
            }
          }
        }
      });

      if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) {
        xMin = 330;
        xMax = 350;
      }
      if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMax <= yMin) {
        yMin = -1;
        yMax = 1;
      }

      // Aplica zoom horizontal do usuário (se definido)
      const effXMin =
        options.axisLimits.xMin !== null ? options.axisLimits.xMin : xMin;
      const effXMax =
        options.axisLimits.xMax !== null ? options.axisLimits.xMax : xMax;

      const ySpan = yMax - yMin;
      const paddedYMin = yMin - ySpan * 0.08;
      const paddedYMax = yMax + ySpan * 0.1;

      // Eixo Y secundário (Absorção no modo dual)
      let sMin = 0;
      let sMax = 1;
      if (hasSecondaryAxis && activeResult) {
        let aMin = Infinity;
        let aMax = -Infinity;
        for (const v of activeResult.integration.absorption) {
          if (Number.isFinite(v)) {
            if (v < aMin) aMin = v;
            if (v > aMax) aMax = v;
          }
        }
        if (Number.isFinite(aMin) && Number.isFinite(aMax) && aMax > aMin) {
          const aSpan = aMax - aMin;
          sMin = aMin - aSpan * 0.08;
          sMax = aMax + aSpan * 0.14;
        }
      }

      return {
        xDomain: [effXMin, effXMax] as [number, number],
        baseYDomain: [paddedYMin, paddedYMax] as [number, number],
        secYDomain: [sMin, sMax] as [number, number],
        xLabel: xLbl,
        yLabel: yLbl,
      };
    }, [
      series,
      options.xAxisMode,
      options.viewMode,
      options.showFitCurve,
      options.axisLimits.xMin,
      options.axisLimits.xMax,
      stackOffsets,
      hasSecondaryAxis,
      activeResult,
    ]);

    // Convenção espectroscópica CW-EPR: no modo Fator g, g decresce da esquerda para a direita
    const xScale = useMemo(() => {
      const dom: [number, number] =
        options.xAxisMode === 'g_factor'
          ? [xDomain[1], xDomain[0]]
          : [xDomain[0], xDomain[1]];
      return scaleLinear().domain(dom).range([plotLeft, plotRight]);
    }, [xDomain, options.xAxisMode, plotLeft, plotRight]);

    // 3. Layout inteligente em 2 passos com occupancyGrid + headroom automático (+16%)
    const layout = useMemo(() => {
      const buildLayoutForYDomain = (yDom: [number, number], sDom: [number, number]) => {
        const yScale = scaleLinear().domain(yDom).range([plotBottom, plotTop]);
        const secYScale = scaleLinear().domain(sDom).range([plotBottom, plotTop]);
        const grid = createOccupancyGrid(plotWidth, plotHeight, 4);

        // Rasteriza linha zero se estiver dentro do domínio
        if (options.viewMode !== 'absorption' && yDom[0] <= 0 && yDom[1] >= 0) {
          const zeroY = yScale(0) - plotTop;
          grid.markPolyline(
            [
              { x: 0, y: zeroY },
              { x: plotWidth, y: zeroY },
            ],
            40,
            2,
          );
        }

        // Rasteriza todas as curvas visíveis
        series.forEach((entry, sIdx) => {
          const xs = getXArray(entry.result, options.xAxisMode);
          const ys =
            options.viewMode === 'absorption'
              ? entry.result.integration.absorption
              : entry.result.derivativeCorrected;
          const off = stackOffsets[sIdx] ?? 0;
          const pts = toGridPoints(xs, ys, xScale, yScale, plotLeft, plotTop, off);
          grid.markPolyline(pts, 180, 4);

          // Curva de ajuste Lorentziana / Gaussiana
          if (
            options.showFitCurve &&
            options.viewMode !== 'absorption' &&
            entry.isActive &&
            entry.result.lineshapeFit
          ) {
            const fitPts = toGridPoints(
              xs,
              entry.result.lineshapeFit.fittedCurve,
              xScale,
              yScale,
              plotLeft,
              plotTop,
              off,
            );
            grid.markPolyline(fitPts, 150, 3);
          }
        });

        // Rasteriza curva de absorção no eixo secundário (modo dual)
        if (hasSecondaryAxis && activeResult) {
          const xs = getXArray(activeResult, options.xAxisMode);
          const absPts = toGridPoints(
            xs,
            activeResult.integration.absorption,
            xScale,
            secYScale,
            plotLeft,
            plotTop,
          );
          grid.markPolyline(absPts, 150, 4);
        }

        // Rasteriza marcadores verticais B0
        if (options.showB0Markers && activeResult) {
          for (const line of activeResult.lines) {
            const lx = getXForLine(line.b0Mt, line.gFactor, options.xAxisMode);
            if (lx === null) continue;
            const px = xScale(lx) - plotLeft;
            if (px >= 0 && px <= plotWidth) {
              grid.markPolyline(
                [
                  { x: px, y: 0 },
                  { x: px, y: plotHeight },
                ],
                35,
                2,
              );
            }
          }
        }

        // Monta itens da legenda (quando multi-amostra, modo dual ou ajuste visível)
        const legendEntries: Array<{
          label: string;
          color: string;
          dashed?: boolean;
        }> = [];

        if (isMultiSeries) {
          series.forEach((s) => {
            legendEntries.push({
              label: truncateLabel(s.name, 22),
              color: s.color,
            });
          });
        } else if (activeEntry) {
          if (hasSecondaryAxis || (options.showFitCurve && activeResult?.lineshapeFit)) {
            legendEntries.push({
              label:
                options.viewMode === 'absorption'
                  ? "Absorção χ''(B)"
                  : "1ª Derivada dχ''/dB",
              color: activeEntry.color,
            });
          }
        }

        if (
          options.showFitCurve &&
          options.viewMode !== 'absorption' &&
          activeResult?.lineshapeFit
        ) {
          legendEntries.push({
            label:
              activeResult.lineshapeFit.selectedModel === 'lorentzian'
                ? 'Ajuste Lorentziano'
                : 'Ajuste Gaussiano',
            color: FIT_COLOR,
            dashed: true,
          });
        }

        if (hasSecondaryAxis) {
          legendEntries.push({
            label: "Absorção χ''(B)",
            color: ABSORPTION_COLOR,
            dashed: true,
          });
        }

        let legendBox = null;
        if (legendEntries.length > 0) {
          const maxLabelW = Math.max(
            ...legendEntries.map((e) => estimateLabelWidth(e.label, 10.5)),
          );
          const legW = Math.min(240, maxLabelW + 34);
          const legH = legendEntries.length * 17 + 12;
          const preferredOrder: LegendCorner[] = [
            'top-right',
            'top-left',
            'bottom-right',
            'bottom-left',
          ];
          legendBox = placeFloatingBox(
            grid,
            { width: legW, height: legH },
            { width: plotWidth, height: plotHeight },
            { preferredOrder, margin: 10, paddingPx: 4 },
          );
        }

        // Caixa resumo (ajuste de forma de linha ou multipleto hiperfino)
        const summaryLines: string[] = [];
        if (activeResult) {
          if (activeResult.hyperfine) {
            const hf = activeResult.hyperfine;
            summaryLines.push(
              `Multipleto: N = ${hf.lineCount} (I = ${hf.nuclearSpinLabel})`,
            );
            summaryLines.push(
              `A = ${fmtPt(hf.couplingAMt, 2)} mT (${fmtPt(hf.couplingAMhz ?? 0, 1)} MHz)`,
            );
            if (hf.gIso !== null) {
              summaryLines.push(`g_{iso} = ${fmtPt(hf.gIso, 4)}`);
            }
          } else if (activeResult.lineshapeFit && options.viewMode !== 'absorption') {
            const fit = activeResult.lineshapeFit;
            summaryLines.push(
              fit.selectedModel === 'lorentzian'
                ? 'Lorentziana (homogêneo)'
                : 'Gaussiana (não homogêneo)',
            );
            summaryLines.push(
              `ΔB_{pp} = ${fmtPt(fit.deltaBppMt, 3)} mT · R^2 = ${fmtPt(fit.r2, 4)}`,
            );
            if (fit.gFactor !== null) {
              summaryLines.push(`g = ${fmtPt(fit.gFactor, 4)}`);
            }
          }
        }

        let summaryBox = null;
        if (summaryLines.length > 0) {
          const maxW = Math.max(
            ...summaryLines.map((l) => estimateLabelWidth(l, 10)),
          );
          const boxW = Math.min(245, maxW + 18);
          const boxH = summaryLines.length * 16 + 12;
          summaryBox = placeFloatingBox(
            grid,
            { width: boxW, height: boxH },
            { width: plotWidth, height: plotHeight },
            {
              preferredOrder: ['top-left', 'bottom-left', 'top-right', 'bottom-right'],
              margin: 10,
              paddingPx: 4,
            },
          );
        }

        // Rótulos inteligentes de ressonância (única chamada a placeSmartLabels)
        const labelInputs: SmartLabelInput[] = [];
        if (options.showB0Markers && activeResult && activeResult.lines.length > 0) {
          const activeOff =
            stackOffsets[series.findIndex((s) => s.id === activeEntry?.id)] ?? 0;

          if (activeResult.hyperfine) {
            // Para multipletos (3 ou 6 linhas), rotula a linha central com g_iso e A,
            // e marca B_0 nas extremas sem poluir
            const midIdx = Math.floor(activeResult.lines.length / 2);
            const midLine = activeResult.lines[midIdx];
            const mx = getXForLine(midLine.b0Mt, midLine.gFactor, options.xAxisMode);
            if (mx !== null) {
              const px = xScale(mx) - plotLeft;
              if (px >= 0 && px <= plotWidth) {
                const anchorY =
                  options.viewMode === 'absorption'
                    ? plotHeight * 0.25
                    : yScale(midLine.yMax + activeOff) - plotTop;
                const gStr =
                  activeResult.hyperfine.gIso !== null
                    ? `g_{iso} = ${fmtPt(activeResult.hyperfine.gIso, 4)}`
                    : `B_0 = ${fmtPt(activeResult.hyperfine.centerFieldMt, 2)} mT`;
                labelInputs.push({
                  id: 'hf-center',
                  text: `${gStr} · A = ${fmtPt(activeResult.hyperfine.couplingAMt, 2)} mT`,
                  anchorX: px,
                  anchorY: Math.max(12, Math.min(plotHeight - 12, anchorY)),
                  priority: 100,
                  fontSize: 10.5,
                  preferredSide: 'top',
                });
              }
            }
          } else if (activeResult.primaryLine) {
            const pLine = activeResult.primaryLine;
            const lx = getXForLine(pLine.b0Mt, pLine.gFactor, options.xAxisMode);
            if (lx !== null) {
              const px = xScale(lx) - plotLeft;
              if (px >= 0 && px <= plotWidth) {
                const anchorY =
                  options.viewMode === 'absorption'
                    ? plotHeight * 0.2
                    : yScale(pLine.yMax + activeOff) - plotTop;
                const primaryText =
                  pLine.gFactor !== null
                    ? `g = ${fmtPt(pLine.gFactor, 4)} (B_0 = ${fmtPt(pLine.b0Mt, 2)} mT)`
                    : `B_0 = ${fmtPt(pLine.b0Mt, 2)} mT`;
                labelInputs.push({
                  id: 'primary-g',
                  text: primaryText,
                  anchorX: px,
                  anchorY: Math.max(12, Math.min(plotHeight - 12, anchorY)),
                  priority: 100,
                  fontSize: 10.5,
                  preferredSide: 'top',
                });

                // Rótulo secundário de largura pico-a-pico
                if (options.viewMode !== 'absorption') {
                  const minX = getXForLine(
                    pLine.bMinMt,
                    pLine.gFactor,
                    options.xAxisMode,
                  );
                  const minPx =
                    minX !== null ? xScale(minX) - plotLeft : px + 14;
                  const minPy = yScale(pLine.yMin + activeOff) - plotTop;
                  labelInputs.push({
                    id: 'primary-dbpp',
                    text: `ΔB_{pp} = ${fmtPt(pLine.deltaBppMt, 3)} mT`,
                    anchorX: Math.max(10, Math.min(plotWidth - 10, minPx)),
                    anchorY: Math.max(12, Math.min(plotHeight - 12, minPy)),
                    priority: 80,
                    fontSize: 10,
                    preferredSide: 'bottom',
                  });
                }
              }
            }
          }
        }

        const placedLabels = placeSmartLabels(
          grid,
          labelInputs,
          { width: plotWidth, height: plotHeight },
          { margin: 6, paddingPx: 3 },
        );

        const needsHeadroom = Boolean(
          legendBox?.needsHeadroom || summaryBox?.needsHeadroom,
        );

        return {
          yScale,
          secYScale,
          legendEntries,
          legendBox,
          summaryLines,
          summaryBox,
          placedLabels,
          needsHeadroom,
        };
      };

      const firstPass = buildLayoutForYDomain(baseYDomain, secYDomain);
      if (!firstPass.needsHeadroom) {
        return { ...firstPass, finalYDomain: baseYDomain, finalSecYDomain: secYDomain };
      }

      // Aplica +16% de headroom automático no eixo Y quando caixas flutuantes colidem
      const ySpan = baseYDomain[1] - baseYDomain[0];
      const expandedY: [number, number] = [
        baseYDomain[0],
        baseYDomain[1] + ySpan * 0.16,
      ];
      const sSpan = secYDomain[1] - secYDomain[0];
      const expandedS: [number, number] = [
        secYDomain[0],
        secYDomain[1] + sSpan * 0.16,
      ];
      const secondPass = buildLayoutForYDomain(expandedY, expandedS);
      return { ...secondPass, finalYDomain: expandedY, finalSecYDomain: expandedS };
    }, [
      baseYDomain,
      secYDomain,
      plotWidth,
      plotHeight,
      plotLeft,
      plotTop,
      plotBottom,
      xScale,
      series,
      options.xAxisMode,
      options.viewMode,
      options.showFitCurve,
      options.showB0Markers,
      stackOffsets,
      hasSecondaryAxis,
      activeResult,
      activeEntry,
      isMultiSeries,
    ]);

    const {
      yScale,
      secYScale,
      legendEntries,
      legendBox,
      summaryLines,
      summaryBox,
      placedLabels,
      finalYDomain,
      finalSecYDomain,
    } = layout;

    const xTicks = useMemo(() => xScale.ticks(6), [xScale]);
    const yTicks = useMemo(() => yScale.ticks(5), [yScale]);
    const secYTicks = useMemo(
      () => (hasSecondaryAxis ? secYScale.ticks(5) : []),
      [hasSecondaryAxis, secYScale],
    );

    const xSpan = Math.abs(xDomain[1] - xDomain[0]);
    const ySpan = Math.abs(finalYDomain[1] - finalYDomain[0]);
    const secYSpan = Math.abs(finalSecYDomain[1] - finalSecYDomain[0]);

    const isZoomed =
      options.axisLimits.xMin !== null || options.axisLimits.xMax !== null;

    // Handlers de zoom horizontal por arraste no SVG
    const clientToSvgX = (e: MouseEvent<SVGSVGElement>): number | null => {
      const svg = internalSvgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return null;
      return ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
    };

    const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
      const sx = clientToSvgX(e);
      if (sx === null || sx < plotLeft || sx > plotRight) return;
      setDragStartX(sx);
      setDragCurrentX(sx);
    };

    const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
      if (dragStartX === null) return;
      const sx = clientToSvgX(e);
      if (sx === null) return;
      setDragCurrentX(Math.max(plotLeft, Math.min(plotRight, sx)));
    };

    const handleMouseUp = () => {
      if (dragStartX !== null && dragCurrentX !== null) {
        const dx = Math.abs(dragCurrentX - dragStartX);
        if (dx >= 12) {
          const v1 = xScale.invert(dragStartX);
          const v2 = xScale.invert(dragCurrentX);
          const nextMin = Math.min(v1, v2);
          const nextMax = Math.max(v1, v2);
          if (Number.isFinite(nextMin) && Number.isFinite(nextMax) && nextMax > nextMin) {
            onChangeOptions({
              ...options,
              axisLimits: {
                ...options.axisLimits,
                xMin: nextMin,
                xMax: nextMax,
              },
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
      const base = sanitizeFileNameBase(activeSampleName ?? 'epr', 'epr_espectro');
      exportSvgFile(internalSvgRef.current, {
        widthMm: 150,
        heightMm: 100,
        fileName: `${base}.svg`,
      });
    };

    const handleQuickPng = (dpi: 300 | 600) => {
      if (!internalSvgRef.current) return;
      const base = sanitizeFileNameBase(activeSampleName ?? 'epr', 'epr_espectro');
      void exportPngFile(internalSvgRef.current, {
        widthMm: 150,
        heightMm: 100,
        dpi,
        fileName: `${base}_${dpi}dpi.png`,
      });
    };

    const dragRectX =
      dragStartX !== null && dragCurrentX !== null
        ? Math.min(dragStartX, dragCurrentX)
        : 0;
    const dragRectW =
      dragStartX !== null && dragCurrentX !== null
        ? Math.abs(dragCurrentX - dragStartX)
        : 0;

    return (
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra superior de controles do gráfico */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {/* Modo de visualização */}
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
              {(
                [
                  { id: 'derivative', label: "1ª Derivada (dχ''/dB)" },
                  { id: 'absorption', label: "Absorção (χ'')" },
                  { id: 'dual', label: 'Derivada + Absorção' },
                ] as ReadonlyArray<{ id: EprPlotViewMode; label: string }>
              ).map((m) => {
                const active = options.viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeOptions({ ...options, viewMode: m.id })}
                    className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* Eixo X: Campo B (mT / G) ou Fator g */}
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
              {(
                [
                  { id: 'field_mT', label: 'B (mT)' },
                  { id: 'field_G', label: 'B (G)' },
                  { id: 'g_factor', label: 'Fator g' },
                ] as ReadonlyArray<{ id: EprPlotXAxisMode; label: string }>
              ).map((ax) => {
                const active = options.xAxisMode === ax.id;
                return (
                  <button
                    key={ax.id}
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        xAxisMode: ax.id,
                        axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
                      })
                    }
                    className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {ax.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles e exportação rápida */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeResult?.lineshapeFit && options.viewMode !== 'absorption' && (
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({
                    ...options,
                    showFitCurve: !options.showFitCurve,
                  })
                }
                className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  options.showFitCurve
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300'
                }`}
              >
                Curva de ajuste
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onChangeOptions({
                  ...options,
                  showB0Markers: !options.showB0Markers,
                })
              }
              className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                options.showB0Markers
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300'
              }`}
            >
              Marcadores B₀
            </button>

            {isMultiSeries && options.viewMode !== 'dual' && (
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({
                    ...options,
                    stackedMode: !options.stackedMode,
                  })
                }
                className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  options.stackedMode
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300'
                }`}
              >
                {options.stackedMode ? 'Empilhado' : 'Sobreposto'}
              </button>
            )}

            {isZoomed && (
              <button
                type="button"
                onClick={handleResetZoom}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/60"
              >
                <RotateCcw className="h-3 w-3" />
                Resetar zoom
              </button>
            )}

            <div className="ml-1 inline-flex items-center gap-1 border-l border-slate-200 pl-2 dark:border-slate-700">
              <button
                type="button"
                onClick={handleQuickSvg}
                title="Exportar SVG vetorial"
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                SVG
              </button>
              <button
                type="button"
                onClick={() => handleQuickPng(300)}
                title="Exportar PNG 300 DPI"
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ImageIcon className="h-3 w-3" />
                PNG 300
              </button>
              <button
                type="button"
                onClick={() => handleQuickPng(600)}
                title="Exportar PNG 600 DPI"
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ImageIcon className="h-3 w-3" />
                PNG 600
              </button>
            </div>
          </div>
        </div>

        {/* Área do SVG de Publicação */}
        <div className="overflow-hidden rounded-lg border border-slate-200/80 bg-white dark:border-slate-700">
          <svg
            ref={internalSvgRef}
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="h-auto w-full select-none"
            style={{ fontFamily: FONT_FAMILY, cursor: 'crosshair' }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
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

            {/* Fundo branco de publicação */}
            <rect
              x={0}
              y={0}
              width={SVG_WIDTH}
              height={SVG_HEIGHT}
              fill="#ffffff"
              data-export-bg="true"
            />

            {/* Título opcional (preserva literalmente nomes de arquivo em snake_case) */}
            {options.title.trim() && (
              <text
                x={plotLeft + plotWidth / 2}
                y={24}
                textAnchor="middle"
                fontSize={13.5}
                fontWeight={600}
                fill="#0f172a"
              >
                {options.title.trim()}
              </text>
            )}

            {/* Grade leve */}
            {options.showGrid && (
              <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3,3">
                {xTicks.map((t, i) => {
                  const px = xScale(t);
                  return (
                    <line
                      key={`gx-${i}`}
                      x1={px}
                      y1={plotTop}
                      x2={px}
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
                      y1={py}
                      x2={plotRight}
                      y2={py}
                    />
                  );
                })}
              </g>
            )}

            {/* Conteúdo recortado dentro da área de plotagem */}
            <g clipPath={`url(#${clipId})`}>
              {/* Linha de referência y = 0 para 1ª derivada */}
              {options.viewMode !== 'absorption' &&
                finalYDomain[0] <= 0 &&
                finalYDomain[1] >= 0 && (
                  <line
                    x1={plotLeft}
                    y1={yScale(0)}
                    x2={plotRight}
                    y2={yScale(0)}
                    stroke="#94a3b8"
                    strokeWidth={0.9}
                    strokeDasharray="4,4"
                  />
                )}

              {/* Marcadores verticais B0 */}
              {options.showB0Markers &&
                activeResult &&
                activeResult.lines.map((line) => {
                  const lx = getXForLine(line.b0Mt, line.gFactor, options.xAxisMode);
                  if (lx === null) return null;
                  const px = xScale(lx);
                  return (
                    <line
                      key={`b0-${line.index}`}
                      x1={px}
                      y1={plotTop}
                      x2={px}
                      y2={plotBottom}
                      stroke="#64748b"
                      strokeWidth={0.95}
                      strokeDasharray="3,3"
                      opacity={0.75}
                    />
                  );
                })}

              {/* Curva de absorção no eixo secundário (modo dual) */}
              {hasSecondaryAxis && activeResult && (
                <path
                  d={buildPath(
                    getXArray(activeResult, options.xAxisMode),
                    activeResult.integration.absorption,
                    xScale,
                    secYScale,
                  )}
                  fill="none"
                  stroke={ABSORPTION_COLOR}
                  strokeWidth={1.7}
                  strokeDasharray="5,3"
                  opacity={0.9}
                />
              )}

              {/* Curvas principais (1ª derivada ou absorção) */}
              {series.map((entry, sIdx) => {
                const xs = getXArray(entry.result, options.xAxisMode);
                const ys =
                  options.viewMode === 'absorption'
                    ? entry.result.integration.absorption
                    : entry.result.derivativeCorrected;
                const off = stackOffsets[sIdx] ?? 0;
                return (
                  <path
                    key={entry.id}
                    d={buildPath(xs, ys, xScale, yScale, off)}
                    fill="none"
                    stroke={entry.color}
                    strokeWidth={entry.isActive ? 2.0 : 1.5}
                    opacity={entry.isActive ? 1 : 0.8}
                  />
                );
              })}

              {/* Curva de ajuste Lorentziana / Gaussiana */}
              {options.showFitCurve &&
                options.viewMode !== 'absorption' &&
                activeEntry &&
                activeResult?.lineshapeFit && (
                  <path
                    d={buildPath(
                      getXArray(activeResult, options.xAxisMode),
                      activeResult.lineshapeFit.fittedCurve,
                      xScale,
                      yScale,
                      stackOffsets[
                        series.findIndex((s) => s.id === activeEntry.id)
                      ] ?? 0,
                    )}
                    fill="none"
                    stroke={FIT_COLOR}
                    strokeWidth={1.65}
                    strokeDasharray="6,3"
                  />
                )}

              {/* Retângulo de seleção do zoom horizontal */}
              {dragRectW > 2 && (
                <rect
                  x={dragRectX}
                  y={plotTop}
                  width={dragRectW}
                  height={plotHeight}
                  fill="#3b82f6"
                  fillOpacity={0.14}
                  stroke="#2563eb"
                  strokeWidth={1}
                />
              )}
            </g>

            {/* Moldura dos eixos */}
            <rect
              x={plotLeft}
              y={plotTop}
              width={plotWidth}
              height={plotHeight}
              fill="none"
              stroke="#1e293b"
              strokeWidth={1.25}
            />

            {/* Ticks e rótulos do eixo X */}
            <g fontSize={10.5} fill="#334155">
              {xTicks.map((t, i) => {
                const px = xScale(t);
                return (
                  <g key={`xt-${i}`} transform={`translate(${px}, ${plotBottom})`}>
                    <line y2={5} stroke="#1e293b" strokeWidth={1.1} />
                    <text y={18} textAnchor="middle">
                      {fmtTick(t, xSpan)}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Ticks e rótulos do eixo Y primário */}
            <g fontSize={10.5} fill="#334155">
              {yTicks.map((t, i) => {
                const py = yScale(t);
                return (
                  <g key={`yt-${i}`} transform={`translate(${plotLeft}, ${py})`}>
                    <line x2={-5} stroke="#1e293b" strokeWidth={1.1} />
                    <text x={-8} dy="0.32em" textAnchor="end">
                      {fmtTick(t, ySpan)}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Ticks e rótulos do eixo Y secundário (Absorção no modo dual) */}
            {hasSecondaryAxis && (
              <g fontSize={10.5} fill={ABSORPTION_COLOR}>
                {secYTicks.map((t, i) => {
                  const py = secYScale(t);
                  return (
                    <g key={`syt-${i}`} transform={`translate(${plotRight}, ${py})`}>
                      <line x2={5} stroke={ABSORPTION_COLOR} strokeWidth={1.1} />
                      <text x={8} dy="0.32em" textAnchor="start">
                        {fmtTick(t, secYSpan)}
                      </text>
                    </g>
                  );
                })}
                <SciText
                  text="Absorção χ'' (u.a.)"
                  x={SVG_WIDTH - 16}
                  y={plotTop + plotHeight / 2}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={600}
                  fill={ABSORPTION_COLOR}
                  transform={`rotate(90, ${SVG_WIDTH - 16}, ${plotTop + plotHeight / 2})`}
                />
              </g>
            )}

            {/* Títulos dos eixos X e Y */}
            <SciText
              text={xLabel}
              x={plotLeft + plotWidth / 2}
              y={SVG_HEIGHT - 12}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#0f172a"
            />
            <SciText
              text={yLabel}
              x={18}
              y={plotTop + plotHeight / 2}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#0f172a"
              transform={`rotate(-90, 18, ${plotTop + plotHeight / 2})`}
            />

            {/* Legenda posicionada via placeFloatingBox */}
            {legendBox && legendEntries.length > 0 && (
              <g
                transform={`translate(${plotLeft + legendBox.x}, ${plotTop + legendBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={legendBox.width}
                  height={legendBox.height}
                  rx={4}
                  fill="#ffffff"
                  fillOpacity={0.92}
                  stroke="#cbd5e1"
                  strokeWidth={0.9}
                />
                {legendEntries.map((item, idx) => {
                  const yPos = 14 + idx * 17;
                  return (
                    <g key={`leg-${idx}`}>
                      <line
                        x1={8}
                        y1={yPos - 3}
                        x2={24}
                        y2={yPos - 3}
                        stroke={item.color}
                        strokeWidth={2}
                        strokeDasharray={item.dashed ? '4,2' : undefined}
                      />
                      <SciText
                        text={item.label}
                        x={30}
                        y={yPos}
                        fontSize={10.5}
                        fill="#1e293b"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Caixa resumo de ajuste / hiperfino via placeFloatingBox */}
            {summaryBox && summaryLines.length > 0 && (
              <g
                transform={`translate(${plotLeft + summaryBox.x}, ${plotTop + summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={summaryBox.width}
                  height={summaryBox.height}
                  rx={4}
                  fill="#ffffff"
                  fillOpacity={0.92}
                  stroke="#cbd5e1"
                  strokeWidth={0.9}
                />
                {summaryLines.map((line, idx) => (
                  <SciText
                    key={`sum-${idx}`}
                    text={line}
                    x={9}
                    y={14 + idx * 16}
                    fontSize={10}
                    fontWeight={idx === 0 ? 600 : 400}
                    fill="#1e293b"
                  />
                ))}
              </g>
            )}

            {/* Rótulos de ressonância fora do clipPath usando LabelPill + SciText */}
            <g>
              {placedLabels.map((lbl) => (
                <g key={lbl.id}>
                  {lbl.leaderLine && (
                    <line
                      x1={plotLeft + lbl.leaderLine.x1}
                      y1={plotTop + lbl.leaderLine.y1}
                      x2={plotLeft + lbl.leaderLine.x2}
                      y2={plotTop + lbl.leaderLine.y2}
                      stroke="#64748b"
                      strokeWidth={0.9}
                      strokeDasharray="2,2"
                    />
                  )}
                  <LabelPill
                    x={plotLeft + lbl.x}
                    y={plotTop + lbl.y}
                    width={lbl.width}
                    height={lbl.height}
                    fill="#ffffff"
                    fillOpacity={0.9}
                    stroke="#cbd5e1"
                    strokeWidth={0.75}
                  />
                  <SciText
                    text={lbl.text}
                    x={plotLeft + lbl.textX}
                    y={plotTop + lbl.textY}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight={600}
                    fill="#0f172a"
                  />
                </g>
              ))}
            </g>
          </svg>
        </div>

        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          Dica: clique e arraste horizontalmente sobre o espectro para aplicar zoom
          na região de interesse.
        </p>
      </div>
    );
  },
);
