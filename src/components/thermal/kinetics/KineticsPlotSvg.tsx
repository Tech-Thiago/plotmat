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
} from '../../../core/export/index.ts';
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
} from '../../../core/plot/index.ts';
import type { KineticsResult } from '../../../modules/thermal/index.ts';
import { getSeriesColor } from '../../plot/palette.ts';
import type { AxisLimits } from '../../plot/types.ts';

export type IsoPlotView = 'ea_vs_alpha' | 'isoconv_lines';
export type IsoLineMethod = 'ofw' | 'kas';
export type AvramiPlotView = 'linear_fit' | 'curve_xt';

export interface KineticsPlotDisplayOptions {
  showGrid: boolean;
  isoView: IsoPlotView;
  isoLineMethod: IsoLineMethod;
  avramiView: AvramiPlotView;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_KINETICS_PLOT_OPTIONS: KineticsPlotDisplayOptions = {
  showGrid: true,
  isoView: 'ea_vs_alpha',
  isoLineMethod: 'ofw',
  avramiView: 'linear_fit',
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface KineticsPlotSvgProps {
  result: KineticsResult;
  options: KineticsPlotDisplayOptions;
  onChangeOptions: (next: KineticsPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 440;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function fmtLinearTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (span < 0.25) return v.toFixed(3).replace('.', ',');
  if (span < 3) return v.toFixed(2).replace('.', ',');
  if (span < 30) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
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

export const KineticsPlotSvg = forwardRef<SVGSVGElement, KineticsPlotSvgProps>(
  function KineticsPlotSvg(
    { result, options, onChangeOptions, activeSampleName = 'cinetica' },
    forwardedRef,
  ) {
    const internalRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(forwardedRef, () => internalRef.current!, []);
    const clipId = `kin-clip-${useId().replace(/:/g, '')}`;

    const [dragStartX, setDragStartX] = useState<number | null>(null);
    const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
    const [busyExport, setBusyExport] = useState<string | null>(null);

    const hasTitle = options.title.trim().length > 0;
    const margin = {
      top: hasTitle ? 44 : 26,
      right: 26,
      bottom: 58,
      left: 78,
    };
    const plotWidth = SVG_WIDTH - margin.left - margin.right;
    const plotHeight = SVG_HEIGHT - margin.top - margin.bottom;

    // Domínios naturais X e Y
    const { xDomain, yDomainBase } = useMemo(() => {
      const xs: number[] = [];
      const ys: number[] = [];

      if (result.mode === 'kissinger') {
        for (const p of result.points) {
          xs.push(p.invTp1000);
          ys.push(p.lnBetaOverTp2, p.yFitted);
        }
      } else if (result.mode === 'isoconversional') {
        if (options.isoView === 'ea_vs_alpha') {
          for (const lv of result.levels) {
            xs.push(lv.alpha);
            ys.push(
              lv.eaOfwKjMol - lv.eaOfwErr,
              lv.eaOfwKjMol + lv.eaOfwErr,
              lv.eaKasKjMol - lv.eaKasErr,
              lv.eaKasKjMol + lv.eaKasErr,
            );
          }
          ys.push(result.meanEaOfw, result.meanEaKas);
        } else {
          for (const lv of result.levels) {
            for (const p of lv.points) {
              xs.push(p.invT1000);
              if (options.isoLineMethod === 'ofw') {
                ys.push(p.yOfw, p.yOfwFit);
              } else {
                ys.push(p.yKas, p.yKasFit);
              }
            }
          }
        }
      } else {
        if (options.avramiView === 'linear_fit') {
          for (const p of result.points) {
            if (p.lnTEff !== null && p.lnNegLn1MinusX !== null) {
              xs.push(p.lnTEff);
              ys.push(p.lnNegLn1MinusX);
            }
          }
          xs.push(...result.fitLine.xLnTEff);
          ys.push(...result.fitLine.yFitted);
        } else {
          for (const p of result.points) {
            xs.push(p.time);
            ys.push(p.fraction, p.predictedFraction);
          }
          ys.push(0, 1);
        }
      }

      if (xs.length === 0 || ys.length === 0) {
        return {
          xDomain: [0, 1] as [number, number],
          yDomainBase: [0, 1] as [number, number],
        };
      }

      let xMin = Math.min(...xs);
      let xMax = Math.max(...xs);
      let yMin = Math.min(...ys);
      let yMax = Math.max(...ys);

      if (xMax - xMin < 1e-6) {
        xMin -= 0.5;
        xMax += 0.5;
      } else {
        const xPad = (xMax - xMin) * 0.06;
        xMin -= xPad;
        xMax += xPad;
      }

      if (result.mode === 'avrami' && options.avramiView === 'curve_xt') {
        xMin = Math.max(0, xMin);
        yMin = -0.02;
        yMax = 1.06;
      } else if (yMax - yMin < 1e-6) {
        const pad = Math.max(Math.abs(yMax) * 0.15, 1);
        yMin -= pad;
        yMax += pad;
      } else {
        const yPad = (yMax - yMin) * 0.14;
        yMin -= yPad;
        yMax += yPad;
      }

      const effXMin =
        options.axisLimits.xMin !== null ? options.axisLimits.xMin : xMin;
      const effXMax =
        options.axisLimits.xMax !== null ? options.axisLimits.xMax : xMax;
      const effYMin =
        options.axisLimits.yMin !== null ? options.axisLimits.yMin : yMin;
      const effYMax =
        options.axisLimits.yMax !== null ? options.axisLimits.yMax : yMax;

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
    }, [
      result,
      options.isoView,
      options.isoLineMethod,
      options.avramiView,
      options.axisLimits,
    ]);

    // Layout anticolisão integrado a src/core/plot/ (com headroom automático)
    const layout = useMemo(() => {
      const computePass = (yDomain: [number, number]) => {
        const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
        const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);

        const grid = createOccupancyGrid(plotWidth, plotHeight);
        const bounds = { width: plotWidth, height: plotHeight };

        // Marca pontos e curvas no occupancy grid
        if (result.mode === 'kissinger') {
          for (const p of result.points) {
            grid.markPoint(xScale(p.invTp1000), yScale(p.lnBetaOverTp2), 8);
          }
          const linePts: GridPoint[] = result.fitLine.xInvTp1000.map(
            (x, i) => ({
              x: xScale(x),
              y: yScale(result.fitLine.yFitted[i]),
            }),
          );
          grid.markPolyline(linePts, 1, 5);
        } else if (result.mode === 'isoconversional') {
          if (options.isoView === 'ea_vs_alpha') {
            const ofwPts: GridPoint[] = result.levels.map((lv) => ({
              x: xScale(lv.alpha),
              y: yScale(lv.eaOfwKjMol),
            }));
            const kasPts: GridPoint[] = result.levels.map((lv) => ({
              x: xScale(lv.alpha),
              y: yScale(lv.eaKasKjMol),
            }));
            grid.markPolyline(ofwPts, 1, 6);
            grid.markPolyline(kasPts, 1, 6);
          } else {
            for (const lv of result.levels) {
              const pts: GridPoint[] = lv.points.map((p) => ({
                x: xScale(p.invT1000),
                y: yScale(
                  options.isoLineMethod === 'ofw' ? p.yOfw : p.yKas,
                ),
              }));
              grid.markPolyline(pts, 1, 4);
            }
          }
        } else {
          if (options.avramiView === 'linear_fit') {
            for (const p of result.points) {
              if (p.lnTEff !== null && p.lnNegLn1MinusX !== null) {
                grid.markPoint(
                  xScale(p.lnTEff),
                  yScale(p.lnNegLn1MinusX),
                  7,
                );
              }
            }
            const fitPts: GridPoint[] = result.fitLine.xLnTEff.map((x, i) => ({
              x: xScale(x),
              y: yScale(result.fitLine.yFitted[i]),
            }));
            grid.markPolyline(fitPts, 1, 5);
          } else {
            const expPts: GridPoint[] = result.points.map((p) => ({
              x: xScale(p.time),
              y: yScale(p.fraction),
            }));
            const predPts: GridPoint[] = result.points.map((p) => ({
              x: xScale(p.time),
              y: yScale(p.predictedFraction),
            }));
            grid.markPolyline(expPts, 1, 5);
            grid.markPolyline(predPts, 1, 5);
          }
        }

        // Caixa resumo (Kissinger e Avrami linear)
        let summaryLines: string[] = [];
        if (result.mode === 'kissinger') {
          summaryLines = [
            `E_{a} = ${fmtPt(result.eaKjMol, 2)} ± ${fmtPt(result.eaStdErrKjMol, 2)} kJ/mol`,
            `A = ${fmtSciPt(result.preExpA)} ${result.preExpUnit}`,
            `R^2 = ${fmtPt(result.r2, 5)}`,
          ];
        } else if (
          result.mode === 'avrami' &&
          options.avramiView === 'linear_fit'
        ) {
          summaryLines = [
            `n = ${fmtPt(result.avramiN, 2)} ± ${fmtPt(result.avramiNErr, 2)}`,
            `k = ${fmtSciPt(result.rateConstantK)} ${result.rateConstantUnit}`,
            `t_{1/2} = ${fmtPt(result.tHalfModel, 2)} ${result.timeUnit}`,
            `R^2 = ${fmtPt(result.r2, 4)}`,
          ];
        }

        let summaryBox: ReturnType<typeof placeFloatingBox> | null = null;
        if (summaryLines.length > 0) {
          const maxW = Math.max(
            ...summaryLines.map((l) => estimateLabelWidth(l, 10.8)),
          );
          const boxW = Math.min(250, Math.max(165, maxW + 24));
          const boxH = summaryLines.length * 17 + 16;
          const preferredOrder: LegendCorner[] =
            result.mode === 'kissinger'
              ? ['top-right', 'bottom-left', 'top-left', 'bottom-right']
              : ['top-left', 'bottom-right', 'top-right', 'bottom-left'];

          summaryBox = placeFloatingBox(
            grid,
            { width: boxW, height: boxH },
            bounds,
            { preferredOrder, margin: 10 },
          );
        }

        // Legenda (Isoconversional e Avrami curva X(t))
        let legendRows: Array<{
          label: string;
          color: string;
          dashed?: boolean;
        }> = [];

        if (result.mode === 'isoconversional') {
          if (options.isoView === 'ea_vs_alpha') {
            legendRows = [
              {
                label: `E_{a,OFW} (média ${fmtPt(result.meanEaOfw, 1)} kJ/mol)`,
                color: '#2563eb',
              },
              {
                label: `E_{a,KAS} (média ${fmtPt(result.meanEaKas, 1)} kJ/mol)`,
                color: '#059669',
              },
            ];
          } else {
            // Mostra até 6 níveis α representativos na legenda para manter legibilidade
            const step =
              result.levels.length > 6
                ? Math.ceil(result.levels.length / 6)
                : 1;
            legendRows = result.levels
              .filter((_, i) => i % step === 0 || i === result.levels.length - 1)
              .map((lv) => {
                const origIdx = result.levels.indexOf(lv);
                return {
                  label: `α = ${fmtPt(lv.alpha, 2)}`,
                  color: getSeriesColor(origIdx),
                };
              });
          }
        } else if (
          result.mode === 'avrami' &&
          options.avramiView === 'curve_xt'
        ) {
          legendRows = [
            { label: 'Experimental X(t)', color: '#1d4ed8' },
            {
              label: `Modelo Avrami (n = ${fmtPt(result.avramiN, 2)})`,
              color: '#dc2626',
            },
          ];
        }

        let legendBox: ReturnType<typeof placeFloatingBox> | null = null;
        if (legendRows.length > 0) {
          const maxTextW = Math.max(
            ...legendRows.map((r) => estimateLabelWidth(r.label, 10.6)),
          );
          const boxW = Math.min(255, Math.max(125, maxTextW + 34));
          const boxH = legendRows.length * 17 + 14;
          const preferredOrder: LegendCorner[] =
            result.mode === 'avrami'
              ? ['top-left', 'bottom-right', 'top-right', 'bottom-left']
              : ['top-right', 'bottom-left', 'top-left', 'bottom-right'];

          legendBox = placeFloatingBox(
            grid,
            { width: boxW, height: boxH },
            bounds,
            { preferredOrder, margin: 10 },
          );
        }

        // Smart labels (LabelPill para t_{1/2} em Avrami X(t))
        const smartInputs: SmartLabelInput[] = [];
        if (
          result.mode === 'avrami' &&
          options.avramiView === 'curve_xt' &&
          Number.isFinite(result.tHalfModel)
        ) {
          const ax = xScale(result.tHalfModel);
          const ay = yScale(0.5);
          if (ax >= 0 && ax <= plotWidth && ay >= 0 && ay <= plotHeight) {
            const text = `t_{1/2} = ${fmtPt(result.tHalfModel, 2)} ${result.timeUnit}`;
            smartInputs.push({
              id: 'avrami-thalf-pill',
              text,
              anchorX: ax,
              anchorY: ay,
              preferredSide: ax > plotWidth * 0.55 ? 'left' : 'right',
              priority: 10,
              width:
                estimateLabelWidth(
                  `t_1/2 = ${fmtPt(result.tHalfModel, 2)} ${result.timeUnit}`,
                  10.5,
                ) + 14,
              height: 20,
            });
          }
        }

        const smartLabels =
          smartInputs.length > 0
            ? placeSmartLabels(grid, smartInputs, bounds)
            : [];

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
        const span = yDomainBase[1] - yDomainBase[0];
        return computePass([yDomainBase[0], yDomainBase[1] + span * 0.24]);
      }
      return pass1;
    }, [
      xDomain,
      yDomainBase,
      plotWidth,
      plotHeight,
      result,
      options.isoView,
      options.isoLineMethod,
      options.avramiView,
      options.axisLimits.yMax,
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

    const xTicks = xScale.ticks(6);
    const yTicks = yScale.ticks(6);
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
      const base = sanitizeFileNameBase(activeSampleName, 'cinetica_termica');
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
        const base = sanitizeFileNameBase(activeSampleName, 'cinetica_termica');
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

    // Rótulos de eixo com subscritos compostos entre chaves para SciText
    let xAxisLabel = '';
    let yAxisLabel = '';
    if (result.mode === 'kissinger') {
      xAxisLabel = '1000 / T_{p} (K^{-1})';
      yAxisLabel = 'ln(β / T_{p}^2)';
    } else if (result.mode === 'isoconversional') {
      if (options.isoView === 'ea_vs_alpha') {
        xAxisLabel = 'Grau de Conversão, α';
        yAxisLabel = 'Energia de Ativação, E_{a} (kJ/mol)';
      } else {
        xAxisLabel = '1000 / T_{α} (K^{-1})';
        yAxisLabel =
          options.isoLineMethod === 'ofw'
            ? 'ln(β)'
            : 'ln(β / T_{α}^2)';
      }
    } else {
      if (options.avramiView === 'linear_fit') {
        xAxisLabel = `ln(t − t_{0}) [${result.timeUnit}]`;
        yAxisLabel = 'ln[−ln(1 − X)]';
      } else {
        xAxisLabel = `Tempo, t (${result.timeUnit})`;
        yAxisLabel = 'Fração Transformada, X(t)';
      }
    }

    return (
      <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra superior de controles de visão e exportação rápida */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {result.mode === 'kissinger' && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                ASTM E698 · Linearização de Kissinger
              </span>
            )}

            {result.mode === 'isoconversional' && (
              <>
                <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        isoView: 'ea_vs_alpha',
                        axisLimits: {
                          xMin: null,
                          xMax: null,
                          yMin: null,
                          yMax: null,
                        },
                      })
                    }
                    className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      options.isoView === 'ea_vs_alpha'
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    Ea(α) vs α
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOptions({
                        ...options,
                        isoView: 'isoconv_lines',
                        axisLimits: {
                          xMin: null,
                          xMax: null,
                          yMin: null,
                          yMax: null,
                        },
                      })
                    }
                    className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      options.isoView === 'isoconv_lines'
                        ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    Retas Isoconversionais
                  </button>
                </div>

                {options.isoView === 'isoconv_lines' && (
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeOptions({
                          ...options,
                          isoLineMethod: 'ofw',
                          axisLimits: {
                            xMin: null,
                            xMax: null,
                            yMin: null,
                            yMax: null,
                          },
                        })
                      }
                      className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                        options.isoLineMethod === 'ofw'
                          ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      OFW
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeOptions({
                          ...options,
                          isoLineMethod: 'kas',
                          axisLimits: {
                            xMin: null,
                            xMax: null,
                            yMin: null,
                            yMax: null,
                          },
                        })
                      }
                      className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                        options.isoLineMethod === 'kas'
                          ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      KAS
                    </button>
                  </div>
                )}
              </>
            )}

            {result.mode === 'avrami' && (
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      avramiView: 'linear_fit',
                      axisLimits: {
                        xMin: null,
                        xMax: null,
                        yMin: null,
                        yMax: null,
                      },
                    })
                  }
                  className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    options.avramiView === 'linear_fit'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Ajuste Linear Avrami
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({
                      ...options,
                      avramiView: 'curve_xt',
                      axisLimits: {
                        xMin: null,
                        xMax: null,
                        yMin: null,
                        yMax: null,
                      },
                    })
                  }
                  className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    options.avramiView === 'curve_xt'
                      ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Curva X(t) vs Tempo
                </button>
              </div>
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

        {/* Gráfico SVG */}
        <div className="overflow-hidden rounded-md border border-slate-200/70 bg-white dark:border-slate-800">
          <svg
            ref={internalRef}
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="block h-auto w-full select-none"
            style={{ fontFamily: FONT_FAMILY }}
            role="img"
            aria-label={`Gráfico de Cinética Térmica — ${result.mode}`}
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

            {hasTitle && (
              <text
                x={margin.left + plotWidth / 2}
                y={24}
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
                  {xTicks.map((t, i) => (
                    <line
                      key={`gx-${i}`}
                      x1={xScale(t)}
                      x2={xScale(t)}
                      y1={0}
                      y2={plotHeight}
                    />
                  ))}
                  {yTicks.map((t, i) => (
                    <line
                      key={`gy-${i}`}
                      x1={0}
                      x2={plotWidth}
                      y1={yScale(t)}
                      y2={yScale(t)}
                    />
                  ))}
                </g>
              )}

              {/* Área recortada de dados */}
              <g clipPath={`url(#${clipId})`}>
                {/* MODO 1: KISSINGER */}
                {result.mode === 'kissinger' && (
                  <>
                    <line
                      x1={xScale(result.fitLine.xInvTp1000[0])}
                      y1={yScale(result.fitLine.yFitted[0])}
                      x2={xScale(result.fitLine.xInvTp1000[1])}
                      y2={yScale(result.fitLine.yFitted[1])}
                      stroke="#dc2626"
                      strokeWidth={2}
                    />
                    {result.points.map((pt) => (
                      <circle
                        key={pt.index}
                        cx={xScale(pt.invTp1000)}
                        cy={yScale(pt.lnBetaOverTp2)}
                        r={4.8}
                        fill="#2563eb"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                    ))}
                  </>
                )}

                {/* MODO 2: ISOCONVERSIONAL — VISÃO Ea(α) vs α */}
                {result.mode === 'isoconversional' &&
                  options.isoView === 'ea_vs_alpha' && (
                    <>
                      {/* Linhas tracejadas das médias */}
                      <line
                        x1={0}
                        x2={plotWidth}
                        y1={yScale(result.meanEaOfw)}
                        y2={yScale(result.meanEaOfw)}
                        stroke="#2563eb"
                        strokeWidth={1.2}
                        strokeDasharray="6 4"
                        opacity={0.65}
                      />
                      <line
                        x1={0}
                        x2={plotWidth}
                        y1={yScale(result.meanEaKas)}
                        y2={yScale(result.meanEaKas)}
                        stroke="#059669"
                        strokeWidth={1.2}
                        strokeDasharray="6 4"
                        opacity={0.65}
                      />

                      {/* Curva OFW */}
                      <polyline
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth={2}
                        points={result.levels
                          .map(
                            (lv) =>
                              `${xScale(lv.alpha).toFixed(2)},${yScale(lv.eaOfwKjMol).toFixed(2)}`,
                          )
                          .join(' ')}
                      />

                      {/* Curva KAS */}
                      <polyline
                        fill="none"
                        stroke="#059669"
                        strokeWidth={2}
                        points={result.levels
                          .map(
                            (lv) =>
                              `${xScale(lv.alpha).toFixed(2)},${yScale(lv.eaKasKjMol).toFixed(2)}`,
                          )
                          .join(' ')}
                      />

                      {/* Barras de erro e marcadores */}
                      {result.levels.map((lv) => {
                        const cx = xScale(lv.alpha);
                        const yOfw = yScale(lv.eaOfwKjMol);
                        const yOfwTop = yScale(lv.eaOfwKjMol + lv.eaOfwErr);
                        const yOfwBot = yScale(lv.eaOfwKjMol - lv.eaOfwErr);
                        const yKas = yScale(lv.eaKasKjMol);
                        const yKasTop = yScale(lv.eaKasKjMol + lv.eaKasErr);
                        const yKasBot = yScale(lv.eaKasKjMol - lv.eaKasErr);

                        return (
                          <g key={lv.alpha}>
                            {/* Erro OFW */}
                            <line
                              x1={cx}
                              x2={cx}
                              y1={yOfwTop}
                              y2={yOfwBot}
                              stroke="#2563eb"
                              strokeWidth={1.2}
                            />
                            <line
                              x1={cx - 3.5}
                              x2={cx + 3.5}
                              y1={yOfwTop}
                              y2={yOfwTop}
                              stroke="#2563eb"
                              strokeWidth={1.2}
                            />
                            <line
                              x1={cx - 3.5}
                              x2={cx + 3.5}
                              y1={yOfwBot}
                              y2={yOfwBot}
                              stroke="#2563eb"
                              strokeWidth={1.2}
                            />
                            <circle
                              cx={cx}
                              cy={yOfw}
                              r={4.2}
                              fill="#2563eb"
                              stroke="#ffffff"
                              strokeWidth={1.2}
                            />

                            {/* Erro KAS */}
                            <line
                              x1={cx}
                              x2={cx}
                              y1={yKasTop}
                              y2={yKasBot}
                              stroke="#059669"
                              strokeWidth={1.2}
                            />
                            <line
                              x1={cx - 3.5}
                              x2={cx + 3.5}
                              y1={yKasTop}
                              y2={yKasTop}
                              stroke="#059669"
                              strokeWidth={1.2}
                            />
                            <line
                              x1={cx - 3.5}
                              x2={cx + 3.5}
                              y1={yKasBot}
                              y2={yKasBot}
                              stroke="#059669"
                              strokeWidth={1.2}
                            />
                            <rect
                              x={cx - 3.8}
                              y={yKas - 3.8}
                              width={7.6}
                              height={7.6}
                              fill="#059669"
                              stroke="#ffffff"
                              strokeWidth={1.2}
                            />
                          </g>
                        );
                      })}
                    </>
                  )}

                {/* MODO 2: ISOCONVERSIONAL — VISÃO RETAS ISOCONVERSIONAIS */}
                {result.mode === 'isoconversional' &&
                  options.isoView === 'isoconv_lines' &&
                  result.levels.map((lv, idx) => {
                    const color = getSeriesColor(idx);
                    const sortedPts = [...lv.points].sort(
                      (a, b) => a.invT1000 - b.invT1000,
                    );
                    const first = sortedPts[0];
                    const last = sortedPts[sortedPts.length - 1];
                    const isOfw = options.isoLineMethod === 'ofw';

                    return (
                      <g key={lv.alpha}>
                        {first && last && (
                          <line
                            x1={xScale(first.invT1000)}
                            y1={yScale(isOfw ? first.yOfwFit : first.yKasFit)}
                            x2={xScale(last.invT1000)}
                            y2={yScale(isOfw ? last.yOfwFit : last.yKasFit)}
                            stroke={color}
                            strokeWidth={1.6}
                          />
                        )}
                        {sortedPts.map((pt, j) => (
                          <circle
                            key={`${lv.alpha}-${j}`}
                            cx={xScale(pt.invT1000)}
                            cy={yScale(isOfw ? pt.yOfw : pt.yKas)}
                            r={3.6}
                            fill={color}
                            stroke="#ffffff"
                            strokeWidth={1}
                          />
                        ))}
                      </g>
                    );
                  })}

                {/* MODO 3: AVRAMI — VISÃO AJUSTE LINEAR */}
                {result.mode === 'avrami' &&
                  options.avramiView === 'linear_fit' && (
                    <>
                      <line
                        x1={xScale(result.fitLine.xLnTEff[0])}
                        y1={yScale(result.fitLine.yFitted[0])}
                        x2={xScale(result.fitLine.xLnTEff[1])}
                        y2={yScale(result.fitLine.yFitted[1])}
                        stroke="#dc2626"
                        strokeWidth={2}
                      />
                      {result.points.map((pt) => {
                        if (pt.lnTEff === null || pt.lnNegLn1MinusX === null) {
                          return null;
                        }
                        return pt.inFitWindow ? (
                          <circle
                            key={pt.index}
                            cx={xScale(pt.lnTEff)}
                            cy={yScale(pt.lnNegLn1MinusX)}
                            r={4.2}
                            fill="#2563eb"
                            stroke="#ffffff"
                            strokeWidth={1.2}
                          />
                        ) : (
                          <circle
                            key={pt.index}
                            cx={xScale(pt.lnTEff)}
                            cy={yScale(pt.lnNegLn1MinusX)}
                            r={3.8}
                            fill="#ffffff"
                            stroke="#94a3b8"
                            strokeWidth={1.4}
                          />
                        );
                      })}
                    </>
                  )}

                {/* MODO 3: AVRAMI — VISÃO CURVA X(t) vs TEMPO */}
                {result.mode === 'avrami' &&
                  options.avramiView === 'curve_xt' && (
                    <>
                      {/* Linhas guia em X = 0,50 e t_1/2 */}
                      {Number.isFinite(result.tHalfModel) && (
                        <g
                          stroke="#64748b"
                          strokeWidth={1}
                          strokeDasharray="4 4"
                          opacity={0.75}
                        >
                          <line
                            x1={0}
                            x2={xScale(result.tHalfModel)}
                            y1={yScale(0.5)}
                            y2={yScale(0.5)}
                          />
                          <line
                            x1={xScale(result.tHalfModel)}
                            x2={xScale(result.tHalfModel)}
                            y1={yScale(0.5)}
                            y2={plotHeight}
                          />
                        </g>
                      )}

                      {/* Curva reconstruída pelo modelo */}
                      <polyline
                        fill="none"
                        stroke="#dc2626"
                        strokeWidth={2}
                        points={result.points
                          .map(
                            (p) =>
                              `${xScale(p.time).toFixed(2)},${yScale(p.predictedFraction).toFixed(2)}`,
                          )
                          .join(' ')}
                      />

                      {/* Pontos experimentais */}
                      {result.points.map((p) => (
                        <circle
                          key={p.index}
                          cx={xScale(p.time)}
                          cy={yScale(p.fraction)}
                          r={3.5}
                          fill="#1d4ed8"
                          stroke="#ffffff"
                          strokeWidth={1}
                        />
                      ))}

                      {/* Marcador em X = 0,50 */}
                      {Number.isFinite(result.tHalfModel) && (
                        <circle
                          cx={xScale(result.tHalfModel)}
                          cy={yScale(0.5)}
                          r={5.2}
                          fill="#f59e0b"
                          stroke="#ffffff"
                          strokeWidth={1.6}
                        />
                      )}
                    </>
                  )}

                {/* Seleção de zoom horizontal */}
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

              {/* Eixos e moldura */}
              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {/* Ticks X */}
              {xTicks.map((t, i) => {
                const x = xScale(t);
                return (
                  <g key={`xt-${i}`} transform={`translate(${x}, ${plotHeight})`}>
                    <line y1={0} y2={5} stroke="#334155" strokeWidth={1.1} />
                    <text
                      y={19}
                      textAnchor="middle"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtLinearTick(t, xSpan)}
                    </text>
                  </g>
                );
              })}

              {/* Ticks Y */}
              {yTicks.map((t, i) => {
                const y = yScale(t);
                return (
                  <g key={`yt-${i}`} transform={`translate(0, ${y})`}>
                    <line x1={-5} x2={0} stroke="#334155" strokeWidth={1.1} />
                    <text
                      x={-9}
                      y={3.8}
                      textAnchor="end"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtLinearTick(t, ySpan)}
                    </text>
                  </g>
                );
              })}

              {/* Rótulo eixo X */}
              <SciText
                text={xAxisLabel}
                x={plotWidth / 2}
                y={plotHeight + 44}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill="#0f172a"
              />

              {/* Rótulo eixo Y */}
              <g
                transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}
              >
                <SciText
                  text={yAxisLabel}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={12.5}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>

              {/* Caixa resumo (placeFloatingBox) */}
              {summaryBox && summaryLines.length > 0 && (
                <g transform={`translate(${summaryBox.x}, ${summaryBox.y})`}>
                  <rect
                    width={summaryBox.width}
                    height={summaryBox.height}
                    rx={6}
                    fill="#ffffff"
                    fillOpacity={0.94}
                    stroke="#cbd5e1"
                    strokeWidth={1}
                  />
                  {summaryLines.map((line, idx) => (
                    <SciText
                      key={idx}
                      text={line}
                      x={10}
                      y={19 + idx * 17}
                      fontSize={10.8}
                      fontWeight={idx === 0 ? 600 : 500}
                      fill="#0f172a"
                    />
                  ))}
                </g>
              )}

              {/* Legenda (placeFloatingBox) */}
              {legendBox && legendRows.length > 0 && (
                <g transform={`translate(${legendBox.x}, ${legendBox.y})`}>
                  <rect
                    width={legendBox.width}
                    height={legendBox.height}
                    rx={6}
                    fill="#ffffff"
                    fillOpacity={0.94}
                    stroke="#cbd5e1"
                    strokeWidth={1}
                  />
                  {legendRows.map((row, idx) => (
                    <g
                      key={idx}
                      transform={`translate(10, ${15 + idx * 17})`}
                    >
                      <line
                        x1={0}
                        x2={14}
                        y1={-3}
                        y2={-3}
                        stroke={row.color}
                        strokeWidth={2.2}
                      />
                      <circle cx={7} cy={-3} r={2.8} fill={row.color} />
                      <SciText
                        text={row.label}
                        x={20}
                        y={1}
                        fontSize={10.5}
                        fontWeight={500}
                        fill="#1e293b"
                      />
                    </g>
                  ))}
                </g>
              )}

              {/* Rótulos inteligentes (LabelPill) */}
              {smartLabels.map((lbl) => (
                <g key={lbl.id}>
                  {lbl.leaderLine && (
                    <line
                      x1={lbl.leaderLine.x1}
                      y1={lbl.leaderLine.y1}
                      x2={lbl.leaderLine.x2}
                      y2={lbl.leaderLine.y2}
                      stroke="#d97706"
                      strokeWidth={1}
                      strokeDasharray="2 2"
                    />
                  )}
                  <LabelPill
                    x={lbl.x}
                    y={lbl.y}
                    width={lbl.width}
                    height={lbl.height}
                    stroke="#d97706"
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
              ))}

              {/* Camada interativa para zoom horizontal */}
              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="transparent"
                className="cursor-crosshair"
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
              />
            </g>
          </svg>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Arraste horizontalmente sobre o gráfico para aplicar zoom no eixo X.
        </p>
      </div>
    );
  },
);
