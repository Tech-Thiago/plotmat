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
  LabelPill,
  placeFloatingBox,
  placeSmartLabels,
  SciText,
  type GridPoint,
  type LegendCorner,
  type SmartLabelInput,
} from '../../core/plot/index.ts';
import type { TribologyResult } from '../../modules/tribology/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export type TaylorScaleMode = 'log_log' | 'linear';

export interface TribologyPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: TribologyResult;
  isActive: boolean;
}

export interface TribologyPlotDisplayOptions {
  showGrid: boolean;
  taylorScale: TaylorScaleMode;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_TRIBOLOGY_PLOT_OPTIONS: TribologyPlotDisplayOptions = {
  showGrid: true,
  taylorScale: 'log_log',
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface TribologyPlotSvgProps {
  series: readonly TribologyPlotSeriesEntry[];
  options: TribologyPlotDisplayOptions;
  onChangeOptions: (next: TribologyPlotDisplayOptions) => void;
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

function fmtLogTick(v: number): string {
  if (v >= 100) return Math.round(v).toString();
  if (v >= 10) return Number(v.toFixed(1)).toString().replace('.', ',');
  if (v >= 1) return Number(v.toFixed(2)).toString().replace('.', ',');
  return v.toPrecision(2).replace('.', ',');
}

function fmtPt(v: number, dec = 2): string {
  if (!Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  '-': '⁻',
  '+': '',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

function fmtSciPt(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '—';
  const [mant, expRaw] = v.toExponential(2).split('e');
  const exp = Number(expRaw);
  const expSup = String(exp)
    .split('')
    .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
    .join('');
  return `${mant.replace('.', ',')} × 10${expSup}`;
}

function truncateLabel(text: string, maxLen: number): string {
  return text.length <= maxLen ? text : `${text.slice(0, maxLen - 1)}…`;
}

export const TribologyPlotSvg = forwardRef<SVGSVGElement, TribologyPlotSvgProps>(
  function TribologyPlotSvg(
    { series, options, onChangeOptions, activeSampleName = 'tribologia' },
    forwardedRef,
  ) {
    const internalRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(forwardedRef, () => internalRef.current!, []);
    const clipId = `trib-clip-${useId().replace(/:/g, '')}`;

    const [dragStartX, setDragStartX] = useState<number | null>(null);
    const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
    const [busyExport, setBusyExport] = useState<string | null>(null);

    const activeEntry = series.find((s) => s.isActive) ?? series[0] ?? null;
    const activeMode = activeEntry?.result.mode ?? 'friction_wear';

    // Exibe apenas séries compatíveis com o modo da amostra ativa
    const modeSeries = useMemo(
      () => series.filter((s) => s.result.mode === activeMode),
      [series, activeMode],
    );

    const isTaylorLog =
      activeMode === 'taylor_life' && options.taylorScale === 'log_log';

    const hasTitle = options.title.trim().length > 0;
    const margin = {
      top: hasTitle ? 44 : 26,
      right: 26,
      bottom: 58,
      left: 76,
    };
    const plotWidth = SVG_WIDTH - margin.left - margin.right;
    const plotHeight = SVG_HEIGHT - margin.top - margin.bottom;

    // Domínios naturais X e Y
    const { xDomain, yDomainBase } = useMemo(() => {
      const xs: number[] = [];
      const ys: number[] = [];

      for (const entry of modeSeries) {
        const res = entry.result;
        if (activeMode === 'friction_wear' && res.frictionWear) {
          for (const pt of res.frictionWear.points) {
            xs.push(pt.distanceM);
            ys.push(pt.cof);
          }
        } else if (activeMode === 'taylor_life' && res.taylorLife) {
          const tl = res.taylorLife;
          for (const pt of tl.points) {
            xs.push(pt.toolLifeMin);
            ys.push(pt.cuttingSpeedMMin);
          }
          xs.push(...tl.curveLifeMin, tl.targetLifeMin);
          ys.push(...tl.curveSpeedMMin, tl.vTargetMMin);
        } else if (activeMode === 'flank_wear' && res.flankWear) {
          const fl = res.flankWear;
          for (const pt of fl.points) {
            xs.push(pt.timeMin);
            ys.push(pt.vbMm);
          }
          ys.push(fl.vbCriterionMm);
        }
      }

      if (xs.length === 0 || ys.length === 0) {
        return {
          xDomain: (isTaylorLog ? [1, 100] : [0, 100]) as [number, number],
          yDomainBase: (isTaylorLog ? [10, 500] : [0, 1]) as [number, number],
        };
      }

      let xMin = Math.min(...xs);
      let xMax = Math.max(...xs);
      let yMin = Math.min(...ys);
      let yMax = Math.max(...ys);

      if (isTaylorLog) {
        const posX = xs.filter((v) => v > 0);
        const posY = ys.filter((v) => v > 0);
        xMin = Math.min(...posX) * 0.8;
        xMax = Math.max(...posX) * 1.28;
        yMin = Math.min(...posY) * 0.76;
        yMax = Math.max(...posY) * 1.2;
      } else {
        if (xMax - xMin < 1e-6) {
          xMin -= 1;
          xMax += 1;
        } else {
          const xPad = (xMax - xMin) * 0.04;
          xMin = Math.max(0, xMin - xPad * 0.5);
          xMax += xPad;
        }

        if (yMax - yMin < 1e-6) {
          const pad = Math.max(Math.abs(yMax) * 0.15, 0.1);
          yMin = Math.max(0, yMin - pad);
          yMax += pad;
        } else {
          const yPad = (yMax - yMin) * 0.12;
          yMin = Math.max(0, yMin - yPad * 0.4);
          yMax += yPad;
        }
      }

      const effXMin =
        options.axisLimits.xMin !== null &&
        (!isTaylorLog || options.axisLimits.xMin > 0)
          ? options.axisLimits.xMin
          : xMin;
      const effXMax =
        options.axisLimits.xMax !== null &&
        (!isTaylorLog || options.axisLimits.xMax > 0)
          ? options.axisLimits.xMax
          : xMax;
      const effYMin =
        options.axisLimits.yMin !== null &&
        (!isTaylorLog || options.axisLimits.yMin > 0)
          ? options.axisLimits.yMin
          : yMin;
      const effYMax =
        options.axisLimits.yMax !== null &&
        (!isTaylorLog || options.axisLimits.yMax > 0)
          ? options.axisLimits.yMax
          : yMax;

      return {
        xDomain:
          effXMax > effXMin
            ? ([effXMin, effXMax] as [number, number])
            : ([xMin, xMax] as [number, number]),
        yDomainBase:
          effYMax > effYMin
            ? ([effYMin, effYMax] as [number, number])
            : ([yMin, yMax] as [number, number]),
      };
    }, [modeSeries, activeMode, isTaylorLog, options.axisLimits]);

    // Layout anticolisão integrado a src/core/plot/ (com headroom automático)
    const layout = useMemo(() => {
      const computePass = (yDomain: [number, number]) => {
        const xScale = isTaylorLog
          ? scaleLog().domain(xDomain).range([0, plotWidth])
          : scaleLinear().domain(xDomain).range([0, plotWidth]);
        const yScale = isTaylorLog
          ? scaleLog().domain(yDomain).range([plotHeight, 0])
          : scaleLinear().domain(yDomain).range([plotHeight, 0]);

        const grid = createOccupancyGrid(plotWidth, plotHeight);
        const bounds = { width: plotWidth, height: plotHeight };

        // Marca curvas e pontos no occupancy grid
        for (const entry of modeSeries) {
          const res = entry.result;
          if (activeMode === 'friction_wear' && res.frictionWear) {
            const pts: GridPoint[] = res.frictionWear.points.map((p) => ({
              x: xScale(p.distanceM),
              y: yScale(p.cof),
            }));
            grid.markPolyline(pts, 1, 4);
          } else if (activeMode === 'taylor_life' && res.taylorLife) {
            const tl = res.taylorLife;
            for (const p of tl.points) {
              grid.markPoint(
                xScale(p.toolLifeMin),
                yScale(p.cuttingSpeedMMin),
                8,
              );
            }
            const curvePts: GridPoint[] = tl.curveLifeMin.map((t, i) => ({
              x: xScale(t),
              y: yScale(tl.curveSpeedMMin[i]),
            }));
            grid.markPolyline(curvePts, 1, 4);
            if (entry.isActive) {
              const tx = xScale(tl.targetLifeMin);
              const ty = yScale(tl.vTargetMMin);
              grid.markPoint(tx, ty, 16);
              grid.markPolyline(
                [
                  { x: tx, y: ty },
                  { x: tx, y: plotHeight },
                ],
                1,
                4,
              );
            }
          } else if (activeMode === 'flank_wear' && res.flankWear) {
            const pts: GridPoint[] = res.flankWear.points.map((p) => ({
              x: xScale(p.timeMin),
              y: yScale(p.vbMm),
            }));
            grid.markPolyline(pts, 1, 4);
            for (const p of pts) {
              grid.markPoint(p.x, p.y, 6);
            }
          }
        }

        // Caixa resumo do modo ativo
        let summaryLines: string[] = [];
        if (activeMode === 'friction_wear' && activeEntry?.result.frictionWear) {
          const fw = activeEntry.result.frictionWear;
          summaryLines = [
            `μ_{est} = ${fmtPt(fw.cofSteadyMean, 3)} ± ${fmtPt(fw.cofSteadyStd, 3)} (CV ${fmtPt(fw.cofSteadyCvPct, 1)}%)`,
            `L_{run-in} = ${fmtPt(fw.runInDistanceM, 0)} m`,
          ];
          if (fw.wear?.specificWearRateMm3Nm !== null && fw.wear?.specificWearRateMm3Nm !== undefined) {
            summaryLines.push(
              `k = ${fmtSciPt(fw.wear.specificWearRateMm3Nm)} mm³/(N·m)`,
            );
          }
        } else if (activeMode === 'taylor_life' && activeEntry?.result.taylorLife) {
          const tl = activeEntry.result.taylorLife;
          summaryLines = [
            `n = ${fmtPt(tl.taylorN, 3)} ± ${fmtPt(tl.taylorNStdErr, 3)}`,
            `C = ${fmtPt(tl.taylorC, 1)} m/min`,
            `R^2 = ${fmtPt(tl.r2, 4)}`,
          ];
        } else if (activeMode === 'flank_wear' && activeEntry?.result.flankWear) {
          const fl = activeEntry.result.flankWear;
          summaryLines = [
            fl.toolLifeMin !== null
              ? `T_{vida} = ${fmtPt(fl.toolLifeMin, 2)} min`
              : 'T_{vida}: não atingida',
            `V_{B,crit} = ${fmtPt(fl.vbCriterionMm, 2)} mm`,
          ];
          if (fl.linearWearRateUmMin !== null) {
            summaryLines.push(
              `dV_{B}/dt = ${fmtPt(fl.linearWearRateUmMin, 2)} µm/min`,
            );
          }
        }

        let summaryBox: ReturnType<typeof placeFloatingBox> | null = null;
        if (summaryLines.length > 0) {
          const maxW = Math.max(
            ...summaryLines.map((l) => estimateLabelWidth(l, 10.8)),
          );
          const boxW = Math.min(245, Math.max(155, maxW + 24));
          const boxH = summaryLines.length * 17 + 16;
          const preferredOrder: LegendCorner[] =
            activeMode === 'taylor_life'
              ? ['top-right', 'bottom-left', 'top-left', 'bottom-right']
              : activeMode === 'flank_wear'
                ? ['top-left', 'bottom-right', 'top-right', 'bottom-left']
                : ['bottom-right', 'top-right', 'bottom-left', 'top-left'];

          summaryBox = placeFloatingBox(
            grid,
            { width: boxW, height: boxH },
            bounds,
            { preferredOrder, margin: 10 },
          );
        }

        // Legenda multi-amostra
        let legendBox: ReturnType<typeof placeFloatingBox> | null = null;
        const legendRows = modeSeries.map((s) => ({
          label: truncateLabel(s.name, 26),
          color: s.color,
        }));
        if (legendRows.length >= 2) {
          const maxTextW = Math.max(
            ...legendRows.map((r) => estimateLabelWidth(r.label, 11)),
          );
          const boxW = Math.min(245, Math.max(130, maxTextW + 34));
          const boxH = legendRows.length * 18 + 14;
          legendBox = placeFloatingBox(
            grid,
            { width: boxW, height: boxH },
            bounds,
            {
              preferredOrder: [
                'top-left',
                'top-right',
                'bottom-left',
                'bottom-right',
              ],
              margin: 10,
            },
          );
        }

        // Rótulos inteligentes (LabelPill)
        const smartInputs: SmartLabelInput[] = [];
        if (activeMode === 'friction_wear' && activeEntry?.result.frictionWear) {
          const fw = activeEntry.result.frictionWear;
          const midDist = (fw.runInDistanceM + fw.totalDistanceM) * 0.5;
          const ax = xScale(midDist);
          const ay = yScale(fw.cofSteadyMean);
          if (ax >= 0 && ax <= plotWidth && ay >= 0 && ay <= plotHeight) {
            const text = `μ_{est} = ${fmtPt(fw.cofSteadyMean, 3)}`;
            smartInputs.push({
              id: 'cof-steady-pill',
              text,
              anchorX: ax,
              anchorY: ay,
              preferredSide: 'top',
              priority: 10,
              width: estimateLabelWidth(`μ_est = ${fmtPt(fw.cofSteadyMean, 3)}`, 10.5) + 14,
              height: 20,
            });
          }
        } else if (activeMode === 'taylor_life' && activeEntry?.result.taylorLife) {
          const tl = activeEntry.result.taylorLife;
          const ax = xScale(tl.targetLifeMin);
          const ay = yScale(tl.vTargetMMin);
          if (ax >= 0 && ax <= plotWidth && ay >= 0 && ay <= plotHeight) {
            const targetStr = fmtPt(tl.targetLifeMin, 0);
            const text = `V_{${targetStr}} = ${fmtPt(tl.vTargetMMin, 1)} m/min`;
            smartInputs.push({
              id: 'taylor-target-pill',
              text,
              anchorX: ax,
              anchorY: ay,
              preferredSide:
                ax > plotWidth * 0.55 || ay > plotHeight * 0.65 ? 'left' : 'top',
              priority: 10,
              width:
                estimateLabelWidth(
                  `V_${targetStr} = ${fmtPt(tl.vTargetMMin, 1)} m/min`,
                  10.5,
                ) + 14,
              height: 20,
            });
          }
        } else if (activeMode === 'flank_wear' && activeEntry?.result.flankWear) {
          const fl = activeEntry.result.flankWear;
          if (fl.criterionReached && fl.toolLifeMin !== null) {
            const ax = xScale(fl.toolLifeMin);
            const ay = yScale(fl.vbCriterionMm);
            if (ax >= 0 && ax <= plotWidth && ay >= 0 && ay <= plotHeight) {
              const text = `T_{vida} = ${fmtPt(fl.toolLifeMin, 2)} min`;
              smartInputs.push({
                id: 'flank-life-pill',
                text,
                anchorX: ax,
                anchorY: ay,
                preferredSide: 'top',
                priority: 10,
                width:
                  estimateLabelWidth(
                    `T_vida = ${fmtPt(fl.toolLifeMin, 2)} min`,
                    10.5,
                  ) + 14,
                height: 20,
              });
            }
          }
        }

        const rawSmartLabels =
          smartInputs.length > 0
            ? placeSmartLabels(grid, smartInputs, bounds)
            : [];

        // Garante margem mínima de 12 px das bordas e distância mínima de 14 px do marcador em Taylor
        const smartLabels = rawSmartLabels.map((lbl) => {
          if (lbl.id !== 'taylor-target-pill') return lbl;
          const borderPad = 12;
          const markerClearance = 14;
          let x = Math.max(
            borderPad,
            Math.min(plotWidth - lbl.width - borderPad, lbl.x),
          );
          let y = Math.max(
            borderPad,
            Math.min(plotHeight - lbl.height - borderPad, lbl.y),
          );

          const overlapsMarker =
            x < lbl.anchorX + markerClearance &&
            x + lbl.width > lbl.anchorX - markerClearance &&
            y < lbl.anchorY + markerClearance &&
            y + lbl.height > lbl.anchorY - markerClearance;

          if (overlapsMarker) {
            // Posiciona acima e à esquerda do marcador com folga garantida
            const leftX = lbl.anchorX - markerClearance - lbl.width;
            const aboveY = lbl.anchorY - markerClearance - lbl.height;
            x = Math.max(
              borderPad,
              Math.min(plotWidth - lbl.width - borderPad, leftX),
            );
            y = Math.max(
              borderPad,
              Math.min(plotHeight - lbl.height - borderPad, aboveY),
            );
          }

          const textX = x + lbl.width / 2;
          const textY = y + lbl.height / 2 + 3.5;
          const cx = Math.max(x, Math.min(x + lbl.width, lbl.anchorX));
          const cy = Math.max(y, Math.min(y + lbl.height, lbl.anchorY));
          return {
            ...lbl,
            x,
            y,
            textX,
            textY,
            leaderLine: {
              x1: lbl.anchorX,
              y1: lbl.anchorY,
              x2: cx,
              y2: cy,
            },
          };
        });

        return {
          xScale,
          yScale,
          yDomain,
          summaryBox,
          summaryLines,
          legendBox,
          legendRows,
          smartLabels,
          needsHeadroom:
            Boolean(summaryBox?.needsHeadroom) ||
            Boolean(legendBox?.needsHeadroom),
        };
      };

      const pass1 = computePass(yDomainBase);
      if (pass1.needsHeadroom && options.axisLimits.yMax === null) {
        if (isTaylorLog) {
          return computePass([yDomainBase[0], yDomainBase[1] * 1.35]);
        }
        const span = yDomainBase[1] - yDomainBase[0];
        return computePass([yDomainBase[0], yDomainBase[1] + span * 0.24]);
      }
      return pass1;
    }, [
      xDomain,
      yDomainBase,
      plotWidth,
      plotHeight,
      modeSeries,
      activeMode,
      isTaylorLog,
      options.axisLimits.yMax,
      activeEntry,
    ]);

    const {
      xScale,
      yScale,
      summaryBox,
      summaryLines,
      legendBox,
      legendRows,
      smartLabels,
    } = layout;

    const xTicks = isTaylorLog ? xScale.ticks(6) : xScale.ticks(6);
    const yTicks = isTaylorLog ? yScale.ticks(6) : yScale.ticks(6);
    const xSpan = xDomain[1] - xDomain[0];
    const ySpan = layout.yDomain[1] - layout.yDomain[0];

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
      const x = toLocalPlotX(e);
      setDragStartX(x);
      setDragCurrentX(x);
    };

    const handleMouseMove = (e: MouseEvent<SVGRectElement>) => {
      if (dragStartX === null) return;
      setDragCurrentX(toLocalPlotX(e));
    };

    const handleMouseUp = () => {
      if (dragStartX !== null && dragCurrentX !== null) {
        const px0 = Math.min(dragStartX, dragCurrentX);
        const px1 = Math.max(dragStartX, dragCurrentX);
        if (px1 - px0 >= 14) {
          const newXMin = xScale.invert(px0);
          const newXMax = xScale.invert(px1);
          onChangeOptions({
            ...options,
            axisLimits: {
              ...options.axisLimits,
              xMin: newXMin,
              xMax: newXMax,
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
      const base = sanitizeFileNameBase(activeSampleName, 'tribologia');
      exportSvgFile(internalRef.current, {
        widthMm: 150,
        heightMm: 100,
        fileName: `${base}_${activeMode}.svg`,
      });
    };

    const handleQuickPng = async (dpi: 300 | 600) => {
      if (!internalRef.current) return;
      setBusyExport(`png-${dpi}`);
      try {
        const base = sanitizeFileNameBase(activeSampleName, 'tribologia');
        await exportPngFile(internalRef.current, {
          widthMm: 150,
          heightMm: 100,
          dpi,
          fileName: `${base}_${activeMode}_${dpi}dpi.png`,
        });
      } finally {
        setBusyExport(null);
      }
    };

    const xAxisLabel =
      activeMode === 'friction_wear'
        ? 'Distância de Deslizamento, L (m)'
        : activeMode === 'taylor_life'
          ? 'Vida de Ferramenta, T (min)'
          : 'Tempo de Usinagem, t (min)';

    const yAxisLabel =
      activeMode === 'friction_wear'
        ? 'Coeficiente de Atrito, μ'
        : activeMode === 'taylor_life'
          ? 'Velocidade de Corte, V_c (m/min)'
          : 'Desgaste de Flanco, V_B (mm)';

    return (
      <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra superior de controles e ações rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {activeMode === 'taylor_life' ? (
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      taylorScale: 'log_log',
                      axisLimits: {
                        xMin: null,
                        xMax: null,
                        yMin: null,
                        yMax: null,
                      },
                    })
                  }
                  className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    options.taylorScale === 'log_log'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Escala Log-Log
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      taylorScale: 'linear',
                      axisLimits: {
                        xMin: null,
                        xMax: null,
                        yMin: null,
                        yMax: null,
                      },
                    })
                  }
                  className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    options.taylorScale === 'linear'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Linear
                </button>
              </div>
            ) : (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {activeMode === 'friction_wear'
                  ? 'ASTM G99 · Atrito & Regime Estacionário'
                  : 'ISO 3685 · Evolução de Desgaste de Flanco V_B'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isZoomed && (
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

        {/* Área do Gráfico SVG */}
        <div className="overflow-hidden rounded-md border border-slate-200/70 bg-white dark:border-slate-800">
          <svg
            ref={internalRef}
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="block h-auto w-full select-none"
            style={{ fontFamily: FONT_FAMILY }}
            role="img"
            aria-label={`Gráfico de Tribologia — ${activeMode}`}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={0} y={0} width={plotWidth} height={plotHeight} />
              </clipPath>
            </defs>

            {/* Fundo branco obrigatório para exportação limpa */}
            <rect
              data-export-bg="true"
              x={0}
              y={0}
              width={SVG_WIDTH}
              height={SVG_HEIGHT}
              fill="#ffffff"
            />

            {/* Título literal (<text>) para não converter snake_case em subscrito */}
            {hasTitle && (
              <text
                x={margin.left + plotWidth / 2}
                y={23}
                textAnchor="middle"
                fontSize={14}
                fontWeight={600}
                fill="#0f172a"
              >
                {options.title}
              </text>
            )}

            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {/* Grade */}
              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3 3">
                  {xTicks.map((t) => (
                    <line
                      key={`gx-${t}`}
                      x1={xScale(t)}
                      x2={xScale(t)}
                      y1={0}
                      y2={plotHeight}
                    />
                  ))}
                  {yTicks.map((t) => (
                    <line
                      key={`gy-${t}`}
                      x1={0}
                      x2={plotWidth}
                      y1={yScale(t)}
                      y2={yScale(t)}
                    />
                  ))}
                </g>
              )}

              {/* Área recortada */}
              <g clipPath={`url(#${clipId})`}>
                {/* Faixa sombreada de running-in no modo friction_wear */}
                {activeMode === 'friction_wear' &&
                  activeEntry?.result.frictionWear && (() => {
                    const fw = activeEntry.result.frictionWear;
                    const x0 = Math.max(0, xScale(fw.points[0].distanceM));
                    const xRun = Math.max(
                      0,
                      Math.min(plotWidth, xScale(fw.runInDistanceM)),
                    );
                    const yMean = yScale(fw.cofSteadyMean);
                    return (
                      <g>
                        {xRun > x0 && (
                          <rect
                            x={x0}
                            y={0}
                            width={xRun - x0}
                            height={plotHeight}
                            fill="#f59e0b"
                            fillOpacity={0.09}
                          />
                        )}
                        <line
                          x1={xRun}
                          x2={xRun}
                          y1={0}
                          y2={plotHeight}
                          stroke="#d97706"
                          strokeWidth={1.1}
                          strokeDasharray="4 3"
                        />
                        <line
                          x1={xRun}
                          x2={plotWidth}
                          y1={yMean}
                          y2={yMean}
                          stroke="#0284c7"
                          strokeWidth={1.5}
                          strokeDasharray="5 3"
                        />
                      </g>
                    );
                  })()}

                {/* Linha horizontal do critério V_B,crit no modo flank_wear */}
                {activeMode === 'flank_wear' &&
                  activeEntry?.result.flankWear && (() => {
                    const fl = activeEntry.result.flankWear;
                    const yCrit = yScale(fl.vbCriterionMm);
                    return (
                      <g>
                        <line
                          x1={0}
                          x2={plotWidth}
                          y1={yCrit}
                          y2={yCrit}
                          stroke="#dc2626"
                          strokeWidth={1.4}
                          strokeDasharray="6 3"
                        />
                        {fl.criterionReached && fl.toolLifeMin !== null && (
                          <>
                            <line
                              x1={xScale(fl.toolLifeMin)}
                              x2={xScale(fl.toolLifeMin)}
                              y1={yCrit}
                              y2={plotHeight}
                              stroke="#dc2626"
                              strokeWidth={1.2}
                              strokeDasharray="4 3"
                            />
                            <circle
                              cx={xScale(fl.toolLifeMin)}
                              cy={yCrit}
                              r={5.5}
                              fill="#ffffff"
                              stroke="#dc2626"
                              strokeWidth={2.2}
                            />
                          </>
                        )}
                      </g>
                    );
                  })()}

                {/* Séries de dados */}
                {modeSeries.map((entry) => {
                  const res = entry.result;
                  const opacity = entry.isActive ? 1 : 0.72;

                  if (activeMode === 'friction_wear' && res.frictionWear) {
                    const path = res.frictionWear.points
                      .map(
                        (p, i) =>
                          `${i === 0 ? 'M' : 'L'} ${xScale(p.distanceM).toFixed(2)} ${yScale(p.cof).toFixed(2)}`,
                      )
                      .join(' ');
                    return (
                      <path
                        key={entry.id}
                        d={path}
                        fill="none"
                        stroke={entry.color}
                        strokeWidth={entry.isActive ? 2.1 : 1.6}
                        opacity={opacity}
                      />
                    );
                  }

                  if (activeMode === 'taylor_life' && res.taylorLife) {
                    const tl = res.taylorLife;
                    const curvePath = tl.curveLifeMin
                      .map(
                        (t, i) =>
                          `${i === 0 ? 'M' : 'L'} ${xScale(t).toFixed(2)} ${yScale(tl.curveSpeedMMin[i]).toFixed(2)}`,
                      )
                      .join(' ');
                    return (
                      <g key={entry.id} opacity={opacity}>
                        <path
                          d={curvePath}
                          fill="none"
                          stroke={entry.color}
                          strokeWidth={entry.isActive ? 2.2 : 1.7}
                        />
                        {tl.points.map((p) => (
                          <circle
                            key={`${entry.id}-tp-${p.index}`}
                            cx={xScale(p.toolLifeMin)}
                            cy={yScale(p.cuttingSpeedMMin)}
                            r={entry.isActive ? 4.6 : 3.8}
                            fill={entry.color}
                            stroke="#ffffff"
                            strokeWidth={1.4}
                          />
                        ))}
                        {entry.isActive && (
                          <g>
                            <line
                              x1={xScale(tl.targetLifeMin)}
                              x2={xScale(tl.targetLifeMin)}
                              y1={yScale(tl.vTargetMMin)}
                              y2={plotHeight}
                              stroke="#0284c7"
                              strokeWidth={1.1}
                              strokeDasharray="4 3"
                            />
                            <circle
                              cx={xScale(tl.targetLifeMin)}
                              cy={yScale(tl.vTargetMMin)}
                              r={5.5}
                              fill="#ffffff"
                              stroke="#0284c7"
                              strokeWidth={2.2}
                            />
                          </g>
                        )}
                      </g>
                    );
                  }

                  if (activeMode === 'flank_wear' && res.flankWear) {
                    const fl = res.flankWear;
                    const path = fl.points
                      .map(
                        (p, i) =>
                          `${i === 0 ? 'M' : 'L'} ${xScale(p.timeMin).toFixed(2)} ${yScale(p.vbMm).toFixed(2)}`,
                      )
                      .join(' ');
                    return (
                      <g key={entry.id} opacity={opacity}>
                        <path
                          d={path}
                          fill="none"
                          stroke={entry.color}
                          strokeWidth={entry.isActive ? 2.1 : 1.6}
                        />
                        {fl.points.map((p) => (
                          <circle
                            key={`${entry.id}-fl-${p.index}`}
                            cx={xScale(p.timeMin)}
                            cy={yScale(p.vbMm)}
                            r={entry.isActive ? 3.8 : 3.2}
                            fill={entry.color}
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        ))}
                      </g>
                    );
                  }

                  return null;
                })}

                {/* Rótulos inteligentes com LabelPill */}
                {smartLabels.map((lbl) => {
                  const accent =
                    activeMode === 'flank_wear' ? '#dc2626' : '#0284c7';
                  return (
                    <g key={lbl.id}>
                      {lbl.leaderLine && (
                        <line
                          x1={lbl.leaderLine.x1}
                          y1={lbl.leaderLine.y1}
                          x2={lbl.leaderLine.x2}
                          y2={lbl.leaderLine.y2}
                          stroke={accent}
                          strokeWidth={1}
                          strokeDasharray="2 2"
                        />
                      )}
                      <LabelPill
                        x={lbl.x}
                        y={lbl.y}
                        width={lbl.width}
                        height={lbl.height}
                        stroke={accent}
                      />
                      <SciText
                        x={lbl.textX}
                        y={lbl.textY}
                        textAnchor="middle"
                        fontSize={10.5}
                        fontWeight={600}
                        fill="#0f172a"
                        text={lbl.text}
                      />
                    </g>
                  );
                })}

                {/* Caixa resumo flutuante */}
                {summaryBox && summaryLines.length > 0 && (
                  <g transform={`translate(${summaryBox.x}, ${summaryBox.y})`}>
                    <rect
                      width={summaryBox.width}
                      height={summaryBox.height}
                      rx={5}
                      fill="#ffffff"
                      fillOpacity={0.94}
                      stroke="#cbd5e1"
                      strokeWidth={1}
                    />
                    {summaryLines.map((line, idx) => (
                      <SciText
                        key={idx}
                        x={10}
                        y={18 + idx * 17}
                        fontSize={idx === 0 ? 11 : 10.5}
                        fontWeight={idx === 0 ? 600 : 400}
                        fill={idx === 0 ? '#0f172a' : '#334155'}
                        text={line}
                      />
                    ))}
                  </g>
                )}

                {/* Legenda multi-amostra */}
                {legendBox && (
                  <g transform={`translate(${legendBox.x}, ${legendBox.y})`}>
                    <rect
                      width={legendBox.width}
                      height={legendBox.height}
                      rx={5}
                      fill="#ffffff"
                      fillOpacity={0.93}
                      stroke="#cbd5e1"
                      strokeWidth={1}
                    />
                    {legendRows.map((row, idx) => {
                      const cy = 15 + idx * 18;
                      return (
                        <g key={`${row.label}-${idx}`}>
                          <circle cx={13} cy={cy} r={4.2} fill={row.color} />
                          <text
                            x={25}
                            y={cy + 3.5}
                            fontSize={11}
                            fill="#0f172a"
                          >
                            {row.label}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Retângulo de seleção de zoom horizontal */}
                {dragStartX !== null && dragCurrentX !== null && (
                  <rect
                    x={Math.min(dragStartX, dragCurrentX)}
                    y={0}
                    width={Math.abs(dragCurrentX - dragStartX)}
                    height={plotHeight}
                    fill="#3b82f6"
                    fillOpacity={0.14}
                    stroke="#2563eb"
                    strokeWidth={1}
                  />
                )}
              </g>

              {/* Moldura científica (4 lados) */}
              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {/* Ticks e rótulos X */}
              {xTicks.map((t) => {
                const x = xScale(t);
                return (
                  <g key={`xt-${t}`} transform={`translate(${x}, ${plotHeight})`}>
                    <line y1={0} y2={5} stroke="#334155" strokeWidth={1.1} />
                    <text
                      y={19}
                      textAnchor="middle"
                      fontSize={11}
                      fill="#334155"
                    >
                      {isTaylorLog ? fmtLogTick(t) : fmtLinearTick(t, xSpan)}
                    </text>
                  </g>
                );
              })}

              {/* Ticks e rótulos Y */}
              {yTicks.map((t) => {
                const y = yScale(t);
                return (
                  <g key={`yt-${t}`} transform={`translate(0, ${y})`}>
                    <line x1={-5} x2={0} stroke="#334155" strokeWidth={1.1} />
                    <text
                      x={-9}
                      dy="0.32em"
                      textAnchor="end"
                      fontSize={11}
                      fill="#334155"
                    >
                      {isTaylorLog ? fmtLogTick(t) : fmtLinearTick(t, ySpan)}
                    </text>
                  </g>
                );
              })}

              {/* Rótulo do Eixo X */}
              <SciText
                x={plotWidth / 2}
                y={plotHeight + 43}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill="#0f172a"
                text={xAxisLabel}
              />

              {/* Rótulo do Eixo Y */}
              <SciText
                transform={`translate(-54, ${plotHeight / 2}) rotate(-90)`}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill="#0f172a"
                text={yAxisLabel}
              />

              {/* Camada transparente para captura de drag de zoom horizontal */}
              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="transparent"
                style={{ cursor: 'crosshair' }}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
              />
            </g>
          </svg>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Dica: clique e arraste horizontalmente sobre o gráfico para dar zoom no
          eixo X.
        </p>
      </div>
    );
  },
);
