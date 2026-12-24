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
import type { XyFitResult } from '../../modules/xyfit/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface XyFitPlotDisplayOptions {
  showGrid: boolean;
  showResiduals: boolean;
  showConfidenceBand: boolean;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_XYFIT_PLOT_OPTIONS: XyFitPlotDisplayOptions = {
  showGrid: true,
  showResiduals: true,
  showConfidenceBand: true,
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface XyFitPlotSvgProps {
  result: XyFitResult;
  color: string;
  options: XyFitPlotDisplayOptions;
  onChangeOptions: (next: XyFitPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT_REG_SPLIT = 500;
const SVG_HEIGHT_SINGLE = 430;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function fmtTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (span < 0.2) return v.toFixed(3).replace('.', ',');
  if (span < 3) return v.toFixed(2).replace('.', ',');
  if (span < 30) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
}

function fmtPt(v: number | null | undefined, dec = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtDofExpr(dof: number): string {
  if (!Number.isFinite(dof)) return 'ν_{eff} = ∞';
  if (dof > 1000) return 'ν_{eff} > 1000';
  return `ν_{eff} = ${dof.toFixed(0)}`;
}

function pickNiceResidualTick(zLimit: number): number {
  const target = zLimit * 0.85;
  const candidates = [
    5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 500, 1000,
  ];
  let best = candidates[0];
  for (const c of candidates) {
    if (c <= target) {
      best = c;
    } else {
      break;
    }
  }
  if (target > 1000) {
    const mag = Math.pow(10, Math.floor(Math.log10(target)));
    return Math.floor(target / mag) * mag;
  }
  return best;
}

function truncateText(text: string, maxLen: number): string {
  return text.length <= maxLen ? text : `${text.slice(0, maxLen - 1)}…`;
}

export const XyFitPlotSvg = forwardRef<SVGSVGElement, XyFitPlotSvgProps>(
  function XyFitPlotSvg(
    { result, color, options, onChangeOptions, activeSampleName = 'xyfit' },
    forwardedRef,
  ) {
    const internalRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(forwardedRef, () => internalRef.current!, []);
    const clipMainId = `xyfit-clip-main-${useId().replace(/:/g, '')}`;
    const clipResId = `xyfit-clip-res-${useId().replace(/:/g, '')}`;

    const [dragStartX, setDragStartX] = useState<number | null>(null);
    const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
    const [busyExport, setBusyExport] = useState<string | null>(null);

    const isRegression = result.mode === 'regression';
    const reg = result.regression;
    const showSplitResiduals =
      isRegression && Boolean(reg?.valid) && options.showResiduals;

    const svgHeight = showSplitResiduals
      ? SVG_HEIGHT_REG_SPLIT
      : SVG_HEIGHT_SINGLE;

    const effectiveTitle =
      options.title.trim().length > 0
        ? options.title.trim()
        : result.mode === 'gum_budget' && result.gumBudget
          ? `Balanço ISO GUM — ${result.gumBudget.measurandName} (${result.gumBudget.measurandSymbol})`
          : result.mode === 'propagation' && result.propagation
            ? `Propagação de Incerteza — ${result.propagation.outputName} (${result.propagation.outputSymbol})`
            : '';

    const hasTitle = effectiveTitle.length > 0;
    const margin = {
      top: hasTitle ? 44 : 24,
      right: 26,
      bottom: 56,
      left: 76,
    };
    const plotWidth = SVG_WIDTH - margin.left - margin.right;
    const innerHeight = svgHeight - margin.top - margin.bottom;

    const gapBetweenPanels = showSplitResiduals ? 22 : 0;
    const mainHeight = showSplitResiduals
      ? Math.round((innerHeight - gapBetweenPanels) * 0.72)
      : innerHeight;
    const resHeight = showSplitResiduals
      ? innerHeight - gapBetweenPanels - mainHeight
      : 0;
    const resTopOffset = margin.top + mainHeight + gapBetweenPanels;

    // --- Domínios e layout para modo REGRESSION ---
    const regLayout = useMemo(() => {
      if (!isRegression || !reg || !reg.valid || reg.points.length === 0) {
        return null;
      }

      const xs: number[] = [];
      const ys: number[] = [];
      for (const pt of reg.points) {
        const sx = pt.sigmaX ?? 0;
        const sy = pt.sigmaY ?? 0;
        xs.push(pt.x - sx, pt.x + sx);
        ys.push(pt.y - sy, pt.y + sy);
      }
      for (const cp of reg.curvePoints) {
        xs.push(cp.x);
        if (options.showConfidenceBand) {
          ys.push(cp.yLower, cp.yUpper);
        } else {
          ys.push(cp.yPred);
        }
      }

      let xMin = Math.min(...xs);
      let xMax = Math.max(...xs);
      let yMin = Math.min(...ys);
      let yMax = Math.max(...ys);

      if (xMax - xMin < 1e-9) {
        xMin -= 1;
        xMax += 1;
      } else {
        const pad = (xMax - xMin) * 0.05;
        xMin -= pad;
        xMax += pad;
      }

      if (yMax - yMin < 1e-9) {
        yMin -= 1;
        yMax += 1;
      } else {
        const pad = (yMax - yMin) * 0.1;
        yMin -= pad;
        yMax += pad;
      }

      const effXMin =
        options.axisLimits.xMin !== null ? options.axisLimits.xMin : xMin;
      const effXMax =
        options.axisLimits.xMax !== null ? options.axisLimits.xMax : xMax;
      const effYMin =
        options.axisLimits.yMin !== null ? options.axisLimits.yMin : yMin;
      const effYMax =
        options.axisLimits.yMax !== null ? options.axisLimits.yMax : yMax;

      const xDomain: [number, number] =
        effXMax > effXMin ? [effXMin, effXMax] : [xMin, xMax];
      const yDomainBase: [number, number] =
        effYMax > effYMin ? [effYMin, effYMax] : [yMin, yMax];

      const isWls = reg.effectiveWeighting !== 'none';
      const summaryLines: string[] = [reg.equationText];
      for (const p of reg.parameters.slice(0, 3)) {
        summaryLines.push(
          `${p.symbol} = ${fmtPt(p.value, 4)} ± ${fmtPt(p.stdErr, 4)}`,
        );
      }
      summaryLines.push(
        isWls && reg.chi2Red !== null
          ? `R^2_{w} = ${fmtPt(reg.r2, 4)}   |   χ²_{red} = ${fmtPt(reg.chi2Red, 3)}`
          : `R^2 = ${fmtPt(reg.r2, 4)}   |   R^2_{adj} = ${fmtPt(reg.r2Adj, 4)}`,
      );

      const computePass = (yDomain: [number, number]) => {
        const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
        const yScale = scaleLinear().domain(yDomain).range([mainHeight, 0]);

        const grid = createOccupancyGrid(plotWidth, mainHeight);
        const bounds = { width: plotWidth, height: mainHeight };

        const curvePts: GridPoint[] = reg.curvePoints.map((cp) => ({
          x: xScale(cp.x),
          y: yScale(cp.yPred),
        }));
        grid.markPolyline(curvePts, 1, 5);

        for (const pt of reg.points) {
          const px = xScale(pt.x);
          const py = yScale(pt.y);
          grid.markPoint(px, py, 8);
          if (pt.sigmaY !== null && pt.sigmaY > 0) {
            grid.markPolyline(
              [
                { x: px, y: yScale(pt.y - pt.sigmaY) },
                { x: px, y: yScale(pt.y + pt.sigmaY) },
              ],
              1,
              3,
            );
          }
        }

        const maxW = Math.max(
          ...summaryLines.map((l) => estimateLabelWidth(l, 10.2)),
        );
        const boxW = Math.min(275, Math.max(175, maxW + 24));
        const boxH = summaryLines.length * 16 + 14;
        const preferredOrder: LegendCorner[] = [
          'top-left',
          'bottom-right',
          'top-right',
          'bottom-left',
        ];
        const summaryBox = placeFloatingBox(
          grid,
          { width: boxW, height: boxH },
          bounds,
          { preferredOrder, margin: 10 },
        );

        return {
          xScale,
          yScale,
          xDomain,
          yDomain,
          summaryBox,
          summaryLines,
          needsHeadroom: Boolean(summaryBox.needsHeadroom),
        };
      };

      const pass1 = computePass(yDomainBase);
      const finalPass =
        pass1.needsHeadroom && options.axisLimits.yMax === null
          ? computePass([
              yDomainBase[0],
              yDomainBase[1] + (yDomainBase[1] - yDomainBase[0]) * 0.24,
            ])
          : pass1;

      // Escala Y dos resíduos padronizados z_i
      const maxAbsZ = Math.max(
        3.5,
        ...reg.points.map((p) => Math.abs(p.standardizedResidual) * 1.15),
      );
      const zLimit = Math.ceil(maxAbsZ * 2) / 2;
      const resYScale = scaleLinear()
        .domain([-zLimit, zLimit])
        .range([resHeight, 0]);

      // Smart labels para outliers no painel de resíduos
      let outlierLabels: ReturnType<typeof placeSmartLabels> = [];
      if (showSplitResiduals && resHeight > 20) {
        const resGrid = createOccupancyGrid(plotWidth, resHeight);
        const inputs: SmartLabelInput[] = [];
        for (const pt of reg.points) {
          const px = finalPass.xScale(pt.x);
          const py = resYScale(pt.standardizedResidual);
          resGrid.markPoint(px, py, 6);
          if (Math.abs(pt.standardizedResidual) > 3 && px >= 0 && px <= plotWidth) {
            const txt = `z = ${fmtPt(pt.standardizedResidual, 1)}`;
            inputs.push({
              id: `outlier-${pt.index}`,
              text: txt,
              anchorX: px,
              anchorY: py,
              preferredSide: pt.standardizedResidual > 0 ? 'bottom' : 'top',
              priority: 10,
              width: estimateLabelWidth(txt, 9.5) + 12,
              height: 18,
            });
          }
        }
        if (inputs.length > 0) {
          outlierLabels = placeSmartLabels(resGrid, inputs, {
            width: plotWidth,
            height: resHeight,
          });
        }
      }

      return {
        ...finalPass,
        zLimit,
        resYScale,
        outlierLabels,
      };
    }, [
      isRegression,
      reg,
      options.showConfidenceBand,
      options.axisLimits,
      plotWidth,
      mainHeight,
      resHeight,
      showSplitResiduals,
    ]);

    // --- Layout Pareto de Variância para GUM / Propagation ---
    const paretoData = useMemo(() => {
      if (result.mode === 'gum_budget' && result.gumBudget) {
        const g = result.gumBudget;
        const items = [...g.components]
          .sort((a, b) => b.varianceSharePct - a.varianceSharePct)
          .map((c) => ({
            id: c.id,
            label: c.name,
            sharePct: c.varianceSharePct,
            subLabel: `u = ${fmtPt(c.standardUncertainty, 5)}${g.unit ? ` ${g.unit}` : ''}`,
          }));
        const summaryLines = [
          `${g.measurandSymbol} = ${fmtPt(g.bestEstimate, 4)} ± ${fmtPt(g.expandedUncertainty, 4)}${g.unit ? ` ${g.unit}` : ''}`,
          `u_{c} = ${fmtPt(g.combinedUncertainty, 5)}${g.unit ? ` ${g.unit}` : ''}`,
          `k = ${fmtPt(g.coverageFactorK, 3)}   |   ${fmtDofExpr(g.effectiveDof)}`,
        ];
        return { items, summaryLines };
      }
      if (result.mode === 'propagation' && result.propagation?.valid) {
        const pr = result.propagation;
        const items = [...pr.sensitivityRows]
          .sort((a, b) => b.varianceSharePct - a.varianceSharePct)
          .map((r) => ({
            id: r.id,
            label: `${r.symbol} (${r.name})`,
            sharePct: r.varianceSharePct,
            subLabel: `|c·u| = ${fmtPt(r.contribution, 5)}`,
          }));
        const summaryLines = [
          `${pr.outputSymbol} = ${fmtPt(pr.outputValue, 4)} ± ${fmtPt(pr.expandedUncertainty, 4)}${pr.outputUnit ? ` ${pr.outputUnit}` : ''}`,
          `u_{c} = ${fmtPt(pr.combinedUncertainty, 4)}${pr.outputUnit ? ` ${pr.outputUnit}` : ''}`,
          `k = ${fmtPt(pr.coverageFactorK, 3)}   |   ${fmtDofExpr(pr.effectiveDof)}`,
        ];
        return { items, summaryLines };
      }
      return null;
    }, [result]);

    const isZoomed =
      options.axisLimits.xMin !== null ||
      options.axisLimits.xMax !== null ||
      options.axisLimits.yMin !== null ||
      options.axisLimits.yMax !== null;

    const toLocalPlotX = (e: MouseEvent<SVGRectElement>): number => {
      const svg = internalRef.current;
      if (!svg) return 0;
      const rect = svg.getBoundingClientRect();
      const scaleX = SVG_WIDTH / rect.width;
      const svgX = (e.clientX - rect.left) * scaleX;
      return Math.max(0, Math.min(plotWidth, svgX - margin.left));
    };

    const handleMouseDown = (e: MouseEvent<SVGRectElement>) => {
      if (!regLayout) return;
      const x = toLocalPlotX(e);
      setDragStartX(x);
      setDragCurrentX(x);
    };

    const handleMouseMove = (e: MouseEvent<SVGRectElement>) => {
      if (dragStartX === null) return;
      setDragCurrentX(toLocalPlotX(e));
    };

    const handleMouseUp = () => {
      if (regLayout && dragStartX !== null && dragCurrentX !== null) {
        const px0 = Math.min(dragStartX, dragCurrentX);
        const px1 = Math.max(dragStartX, dragCurrentX);
        if (px1 - px0 >= 14) {
          onChangeOptions({
            ...options,
            axisLimits: {
              ...options.axisLimits,
              xMin: regLayout.xScale.invert(px0),
              xMax: regLayout.xScale.invert(px1),
            },
          });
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
      if (!internalRef.current) return;
      const base = sanitizeFileNameBase(activeSampleName, 'xyfit');
      exportSvgFile(internalRef.current, {
        widthMm: 150,
        heightMm: 100,
        fileName: `${base}_${result.mode}.svg`,
      });
    };

    const handleQuickPng = async (dpi: 300 | 600) => {
      if (!internalRef.current) return;
      setBusyExport(`png-${dpi}`);
      try {
        const base = sanitizeFileNameBase(activeSampleName, 'xyfit');
        await exportPngFile(internalRef.current, {
          widthMm: 150,
          heightMm: 100,
          dpi,
          fileName: `${base}_${result.mode}_${dpi}dpi.png`,
        });
      } finally {
        setBusyExport(null);
      }
    };

    const xAxisTitle = result.resolvedParams.xUnit
      ? `${result.resolvedParams.xLabel} (${result.resolvedParams.xUnit})`
      : result.resolvedParams.xLabel;
    const yAxisTitle = result.resolvedParams.yUnit
      ? `${result.resolvedParams.yLabel} (${result.resolvedParams.yUnit})`
      : result.resolvedParams.yLabel;

    return (
      <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra superior de controles */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {isRegression ? (
              <>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={options.showResiduals}
                    onChange={(e) =>
                      onChangeOptions({
                        ...options,
                        showResiduals: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  Mostrar resíduos (z_i)
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={options.showConfidenceBand}
                    onChange={(e) =>
                      onChangeOptions({
                        ...options,
                        showConfidenceBand: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  Banda de confiança
                </label>
              </>
            ) : (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pareto · Contribuição na Variância Combinada (uᵢ² / u_c²)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isRegression && isZoomed && (
              <button
                type="button"
                onClick={handleResetZoom}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
              >
                <RotateCcw className="h-3 w-3" />
                Resetar zoom
              </button>
            )}
            <button
              type="button"
              onClick={handleQuickSvg}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
            >
              <Download className="h-3 w-3" />
              SVG
            </button>
            <button
              type="button"
              disabled={busyExport !== null}
              onClick={() => void handleQuickPng(300)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
            >
              <ImageIcon className="h-3 w-3" />
              PNG 300
            </button>
            <button
              type="button"
              disabled={busyExport !== null}
              onClick={() => void handleQuickPng(600)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
            >
              <ImageIcon className="h-3 w-3" />
              PNG 600
            </button>
          </div>
        </div>

        {/* SVG Principal */}
        <div className="overflow-hidden rounded-md border border-slate-200/70 bg-white dark:border-slate-800">
          <svg
            ref={internalRef}
            viewBox={`0 0 ${SVG_WIDTH} ${svgHeight}`}
            className="block h-auto w-full select-none"
            style={{ fontFamily: FONT_FAMILY }}
            role="img"
            aria-label={`Gráfico de Ajuste XY & Incerteza — ${result.mode}`}
          >
            <defs>
              <clipPath id={clipMainId}>
                <rect x={0} y={0} width={plotWidth} height={mainHeight} />
              </clipPath>
              {showSplitResiduals && (
                <clipPath id={clipResId}>
                  <rect x={0} y={0} width={plotWidth} height={resHeight} />
                </clipPath>
              )}
            </defs>

            {/* Fundo branco obrigatório para exportação */}
            <rect
              data-export-bg="true"
              x={0}
              y={0}
              width={SVG_WIDTH}
              height={svgHeight}
              fill="#ffffff"
            />

            {/* Título literal (<text>) */}
            {hasTitle && (
              <text
                x={SVG_WIDTH / 2}
                y={24}
                textAnchor="middle"
                fontSize={13.5}
                fontWeight={700}
                fill="#0f172a"
              >
                {effectiveTitle}
              </text>
            )}

            {/* === RENDERIZAÇÃO MODO REGRESSION === */}
            {isRegression && reg && regLayout && (
              <>
                <g transform={`translate(${margin.left}, ${margin.top})`}>
                  {/* Grade do painel superior */}
                  {options.showGrid && (
                    <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3,3">
                      {regLayout.xScale.ticks(6).map((t, i) => (
                        <line
                          key={`gx-${i}`}
                          x1={regLayout.xScale(t)}
                          x2={regLayout.xScale(t)}
                          y1={0}
                          y2={mainHeight}
                        />
                      ))}
                      {regLayout.yScale.ticks(5).map((t, i) => (
                        <line
                          key={`gy-${i}`}
                          x1={0}
                          x2={plotWidth}
                          y1={regLayout.yScale(t)}
                          y2={regLayout.yScale(t)}
                        />
                      ))}
                    </g>
                  )}

                  {/* Conteúdo clipado do painel superior */}
                  <g clipPath={`url(#${clipMainId})`}>
                    {/* Banda de confiança sombreada */}
                    {options.showConfidenceBand && reg.curvePoints.length >= 2 && (
                      <path
                        d={
                          reg.curvePoints
                            .map(
                              (cp, idx) =>
                                `${idx === 0 ? 'M' : 'L'}${regLayout.xScale(cp.x).toFixed(2)},${regLayout.yScale(cp.yUpper).toFixed(2)}`,
                            )
                            .join(' ') +
                          ' ' +
                          [...reg.curvePoints]
                            .reverse()
                            .map(
                              (cp) =>
                                `L${regLayout.xScale(cp.x).toFixed(2)},${regLayout.yScale(cp.yLower).toFixed(2)}`,
                            )
                            .join(' ') +
                          ' Z'
                        }
                        fill={color}
                        fillOpacity={0.14}
                      />
                    )}

                    {/* Curva ajustada */}
                    {reg.curvePoints.length >= 2 && (
                      <path
                        d={reg.curvePoints
                          .map(
                            (cp, idx) =>
                              `${idx === 0 ? 'M' : 'L'}${regLayout.xScale(cp.x).toFixed(2)},${regLayout.yScale(cp.yPred).toFixed(2)}`,
                          )
                          .join(' ')}
                        fill="none"
                        stroke={color}
                        strokeWidth={2.2}
                      />
                    )}

                    {/* Barras de erro (σ_y e σ_x) + Pontos experimentais */}
                    {reg.points.map((pt) => {
                      const cx = regLayout.xScale(pt.x);
                      const cy = regLayout.yScale(pt.y);
                      const isOutlier = Math.abs(pt.standardizedResidual) > 3;
                      const ptFill = isOutlier ? '#dc2626' : '#ffffff';
                      const ptStroke = isOutlier ? '#b91c1c' : color;

                      return (
                        <g key={pt.index}>
                          {pt.sigmaY !== null && pt.sigmaY > 0 && (
                            <g stroke="#475569" strokeWidth={1.1}>
                              <line
                                x1={cx}
                                x2={cx}
                                y1={regLayout.yScale(pt.y - pt.sigmaY)}
                                y2={regLayout.yScale(pt.y + pt.sigmaY)}
                              />
                              <line
                                x1={cx - 3.5}
                                x2={cx + 3.5}
                                y1={regLayout.yScale(pt.y - pt.sigmaY)}
                                y2={regLayout.yScale(pt.y - pt.sigmaY)}
                              />
                              <line
                                x1={cx - 3.5}
                                x2={cx + 3.5}
                                y1={regLayout.yScale(pt.y + pt.sigmaY)}
                                y2={regLayout.yScale(pt.y + pt.sigmaY)}
                              />
                            </g>
                          )}
                          {pt.sigmaX !== null && pt.sigmaX > 0 && (
                            <g stroke="#64748b" strokeWidth={1.1}>
                              <line
                                x1={regLayout.xScale(pt.x - pt.sigmaX)}
                                x2={regLayout.xScale(pt.x + pt.sigmaX)}
                                y1={cy}
                                y2={cy}
                              />
                              <line
                                x1={regLayout.xScale(pt.x - pt.sigmaX)}
                                x2={regLayout.xScale(pt.x - pt.sigmaX)}
                                y1={cy - 3.5}
                                y2={cy + 3.5}
                              />
                              <line
                                x1={regLayout.xScale(pt.x + pt.sigmaX)}
                                x2={regLayout.xScale(pt.x + pt.sigmaX)}
                                y1={cy - 3.5}
                                y2={cy + 3.5}
                              />
                            </g>
                          )}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={4}
                            fill={ptFill}
                            stroke={ptStroke}
                            strokeWidth={1.8}
                          />
                        </g>
                      );
                    })}
                  </g>

                  {/* Moldura do painel superior */}
                  <rect
                    x={0}
                    y={0}
                    width={plotWidth}
                    height={mainHeight}
                    fill="none"
                    stroke="#334155"
                    strokeWidth={1.2}
                  />

                  {/* Ticks Y do painel superior */}
                  {regLayout.yScale.ticks(5).map((t, i) => {
                    const y = regLayout.yScale(t);
                    return (
                      <g key={`yt-${i}`}>
                        <line
                          x1={-5}
                          x2={0}
                          y1={y}
                          y2={y}
                          stroke="#334155"
                          strokeWidth={1}
                        />
                        <text
                          x={-9}
                          y={y + 3.5}
                          textAnchor="end"
                          fontSize={10.5}
                          fill="#334155"
                        >
                          {fmtTick(
                            t,
                            regLayout.yDomain[1] - regLayout.yDomain[0],
                          )}
                        </text>
                      </g>
                    );
                  })}

                  {/* Ticks X (se não houver painel de resíduos) */}
                  {!showSplitResiduals &&
                    regLayout.xScale.ticks(6).map((t, i) => {
                      const x = regLayout.xScale(t);
                      return (
                        <g key={`xt-${i}`}>
                          <line
                            x1={x}
                            x2={x}
                            y1={mainHeight}
                            y2={mainHeight + 5}
                            stroke="#334155"
                            strokeWidth={1}
                          />
                          <text
                            x={x}
                            y={mainHeight + 18}
                            textAnchor="middle"
                            fontSize={10.5}
                            fill="#334155"
                          >
                            {fmtTick(
                              t,
                              regLayout.xDomain[1] - regLayout.xDomain[0],
                            )}
                          </text>
                        </g>
                      );
                    })}

                  {/* Rótulo Y */}
                  <text
                    transform={`translate(${-56}, ${mainHeight / 2}) rotate(-90)`}
                    textAnchor="middle"
                    fontSize={11.5}
                    fontWeight={600}
                    fill="#1e293b"
                  >
                    {yAxisTitle}
                  </text>

                  {/* Caixa resumo posicionada via placeFloatingBox */}
                  <g
                    transform={`translate(${regLayout.summaryBox.x}, ${regLayout.summaryBox.y})`}
                  >
                    <rect
                      x={0}
                      y={0}
                      width={regLayout.summaryBox.width}
                      height={regLayout.summaryBox.height}
                      rx={5}
                      fill="#ffffff"
                      fillOpacity={0.94}
                      stroke="#cbd5e1"
                      strokeWidth={1}
                    />
                    {regLayout.summaryLines.map((line, idx) => (
                      <SciText
                        key={idx}
                        text={line}
                        x={10}
                        y={17 + idx * 16}
                        fontSize={idx === 0 ? 10.5 : 10}
                        fontWeight={idx === 0 ? 700 : 500}
                        fill={idx === 0 ? '#0f172a' : '#334155'}
                      />
                    ))}
                  </g>

                  {/* Overlay de seleção para zoom horizontal */}
                  {dragStartX !== null && dragCurrentX !== null && (
                    <rect
                      x={Math.min(dragStartX, dragCurrentX)}
                      y={0}
                      width={Math.abs(dragCurrentX - dragStartX)}
                      height={mainHeight}
                      fill="#2563eb"
                      fillOpacity={0.14}
                      stroke="#2563eb"
                      strokeWidth={1}
                    />
                  )}
                  <rect
                    x={0}
                    y={0}
                    width={plotWidth}
                    height={mainHeight}
                    fill="transparent"
                    style={{ cursor: 'crosshair' }}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseUp}
                  />
                </g>

                {/* === PAINEL INFERIOR DE RESÍDUOS PADRONIZADOS z_i === */}
                {showSplitResiduals && (
                  <g transform={`translate(${margin.left}, ${resTopOffset})`}>
                    {/* Faixa ±2σ suave */}
                    <rect
                      x={0}
                      y={regLayout.resYScale(2)}
                      width={plotWidth}
                      height={
                        regLayout.resYScale(-2) - regLayout.resYScale(2)
                      }
                      fill="#f1f5f9"
                      fillOpacity={0.8}
                    />

                    {/* Linhas de referência 0, ±2σ, ±3σ */}
                    <line
                      x1={0}
                      x2={plotWidth}
                      y1={regLayout.resYScale(0)}
                      y2={regLayout.resYScale(0)}
                      stroke="#475569"
                      strokeWidth={1}
                    />
                    {[-2, 2].map((lvl) => (
                      <line
                        key={`z2-${lvl}`}
                        x1={0}
                        x2={plotWidth}
                        y1={regLayout.resYScale(lvl)}
                        y2={regLayout.resYScale(lvl)}
                        stroke="#94a3b8"
                        strokeWidth={0.9}
                        strokeDasharray="4,3"
                      />
                    ))}
                    {[-3, 3].map((lvl) => (
                      <line
                        key={`z3-${lvl}`}
                        x1={0}
                        x2={plotWidth}
                        y1={regLayout.resYScale(lvl)}
                        y2={regLayout.resYScale(lvl)}
                        stroke="#ef4444"
                        strokeWidth={0.9}
                        strokeDasharray="3,3"
                      />
                    ))}

                    {/* Pontos de resíduos */}
                    <g clipPath={`url(#${clipResId})`}>
                      {reg.points.map((pt) => {
                        const px = regLayout.xScale(pt.x);
                        const py = regLayout.resYScale(pt.standardizedResidual);
                        const y0 = regLayout.resYScale(0);
                        const isOutlier =
                          Math.abs(pt.standardizedResidual) > 3;
                        const c = isOutlier ? '#dc2626' : color;
                        return (
                          <g key={`res-${pt.index}`}>
                            <line
                              x1={px}
                              x2={px}
                              y1={y0}
                              y2={py}
                              stroke={c}
                              strokeOpacity={0.5}
                              strokeWidth={1.2}
                            />
                            <circle
                              cx={px}
                              cy={py}
                              r={isOutlier ? 4.2 : 3.4}
                              fill={isOutlier ? '#dc2626' : '#ffffff'}
                              stroke={c}
                              strokeWidth={1.6}
                            />
                          </g>
                        );
                      })}

                      {/* Etiquetas inteligentes para outliers */}
                      {regLayout.outlierLabels.map((lbl) => (
                        <g key={lbl.id}>
                          {lbl.leaderLine && (
                            <line
                              x1={lbl.leaderLine.x1}
                              y1={lbl.leaderLine.y1}
                              x2={lbl.leaderLine.x2}
                              y2={lbl.leaderLine.y2}
                              stroke="#dc2626"
                              strokeWidth={0.9}
                            />
                          )}
                          <LabelPill
                            x={lbl.x}
                            y={lbl.y}
                            width={lbl.width}
                            height={lbl.height}
                            stroke="#dc2626"
                          />
                          <SciText
                            x={lbl.textX}
                            y={lbl.textY}
                            textAnchor="middle"
                            fontSize={9.5}
                            fontWeight={600}
                            fill="#991b1b"
                            text={lbl.text}
                          />
                        </g>
                      ))}
                    </g>

                    {/* Moldura resíduos */}
                    <rect
                      x={0}
                      y={0}
                      width={plotWidth}
                      height={resHeight}
                      fill="none"
                      stroke="#334155"
                      strokeWidth={1.1}
                    />

                    {/* Ticks Y dos resíduos (adaptativos para evitar sobreposição com outliers extremos) */}
                    {(() => {
                      const pxPer3 = Math.abs(
                        regLayout.resYScale(0) - regLayout.resYScale(3),
                      );
                      const tickLevels =
                        pxPer3 >= 12
                          ? [-3, 0, 3]
                          : (() => {
                              const mt = pickNiceResidualTick(regLayout.zLimit);
                              return [-mt, 0, mt];
                            })();
                      return tickLevels.map((lvl) => {
                        const y = regLayout.resYScale(lvl);
                        return (
                          <g key={`ryt-${lvl}`}>
                            <line
                              x1={-4}
                              x2={0}
                              y1={y}
                              y2={y}
                              stroke="#334155"
                              strokeWidth={1}
                            />
                            <text
                              x={-8}
                              y={y + 3}
                              textAnchor="end"
                              fontSize={9.5}
                              fill="#475569"
                            >
                              {lvl > 0 ? `+${lvl}` : String(lvl)}
                            </text>
                          </g>
                        );
                      });
                    })()}

                    <g transform={`translate(${-56}, ${resHeight / 2}) rotate(-90)`}>
                      <SciText
                        x={0}
                        y={0}
                        textAnchor="middle"
                        fontSize={10.5}
                        fontWeight={600}
                        fill="#334155"
                        text="Resíduo z_{i}"
                      />
                    </g>

                    {/* Ticks X compartilhados no rodapé */}
                    {regLayout.xScale.ticks(6).map((t, i) => {
                      const x = regLayout.xScale(t);
                      return (
                        <g key={`rxt-${i}`}>
                          <line
                            x1={x}
                            x2={x}
                            y1={resHeight}
                            y2={resHeight + 5}
                            stroke="#334155"
                            strokeWidth={1}
                          />
                          <text
                            x={x}
                            y={resHeight + 18}
                            textAnchor="middle"
                            fontSize={10.5}
                            fill="#334155"
                          >
                            {fmtTick(
                              t,
                              regLayout.xDomain[1] - regLayout.xDomain[0],
                            )}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Título do eixo X */}
                <text
                  x={margin.left + plotWidth / 2}
                  y={svgHeight - 12}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={600}
                  fill="#1e293b"
                >
                  {xAxisTitle}
                </text>
              </>
            )}

            {/* === RENDERIZAÇÃO PARETO DE VARIÂNCIA (GUM / PROPAGATION) === */}
            {!isRegression && paretoData && (
              <g transform={`translate(200, ${margin.top + 8})`}>
                {(() => {
                  const barAreaW = SVG_WIDTH - 200 - 95;
                  const summaryH = 68;
                  const barAreaH = Math.max(
                    120,
                    innerHeight - summaryH - 22,
                  );
                  const xBarScale = scaleLinear()
                    .domain([0, 100])
                    .range([0, barAreaW]);
                  const count = Math.max(1, paretoData.items.length);
                  const rowPitch = Math.min(46, barAreaH / count);
                  const barH = Math.min(26, rowPitch * 0.62);

                  return (
                    <>
                      {/* Grade vertical 0–100% */}
                      {[0, 25, 50, 75, 100].map((pct) => {
                        const x = xBarScale(pct);
                        return (
                          <g key={`pg-${pct}`}>
                            <line
                              x1={x}
                              x2={x}
                              y1={0}
                              y2={count * rowPitch + 4}
                              stroke="#e2e8f0"
                              strokeWidth={0.9}
                              strokeDasharray={pct === 0 ? undefined : '3,3'}
                            />
                            <text
                              x={x}
                              y={count * rowPitch + 20}
                              textAnchor="middle"
                              fontSize={10}
                              fill="#475569"
                            >
                              {pct}%
                            </text>
                          </g>
                        );
                      })}

                      {/* Barras horizontais ordenadas */}
                      {paretoData.items.map((item, idx) => {
                        const yTop = idx * rowPitch + (rowPitch - barH) / 2;
                        const w = Math.max(2, xBarScale(item.sharePct));
                        return (
                          <g key={item.id}>
                            <text
                              x={-10}
                              y={yTop + barH / 2 + 3.5}
                              textAnchor="end"
                              fontSize={10.8}
                              fontWeight={idx === 0 ? 700 : 500}
                              fill="#1e293b"
                            >
                              {truncateText(item.label, 28)}
                            </text>
                            <rect
                              x={0}
                              y={yTop}
                              width={w}
                              height={barH}
                              rx={3}
                              fill={idx === 0 ? color : '#64748b'}
                              fillOpacity={idx === 0 ? 0.9 : 0.72}
                            />
                            <text
                              x={w + 8}
                              y={yTop + barH / 2 + 3.5}
                              textAnchor="start"
                              fontSize={10.5}
                              fontWeight={600}
                              fill="#0f172a"
                            >
                              {fmtPt(item.sharePct, 1)}%
                            </text>
                          </g>
                        );
                      })}

                      <text
                        x={barAreaW / 2}
                        y={count * rowPitch + 38}
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight={600}
                        fill="#334155"
                      >
                        Participação na Variância Combinada (%)
                      </text>

                      {/* Caixa resumo ISO GUM no rodapé da área */}
                      <g transform={`translate(0, ${innerHeight - summaryH})`}>
                        <rect
                          x={0}
                          y={0}
                          width={barAreaW + 65}
                          height={summaryH - 4}
                          rx={6}
                          fill="#f8fafc"
                          stroke="#cbd5e1"
                          strokeWidth={1}
                        />
                        {paretoData.summaryLines.map((line, idx) => (
                          <SciText
                            key={idx}
                            text={line}
                            x={14}
                            y={19 + idx * 17}
                            fontSize={idx === 0 ? 11.5 : 10.5}
                            fontWeight={idx === 0 ? 700 : 500}
                            fill={idx === 0 ? '#0f172a' : '#334155'}
                          />
                        ))}
                      </g>
                    </>
                  );
                })()}
              </g>
            )}
          </svg>
        </div>
      </div>
    );
  },
);
