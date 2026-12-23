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
import type { ViscometryResult } from '../../modules/viscometry/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export type ViscometryPlotSubMode = 'eta_vs_T' | 'arrhenius';

export interface ViscometryPlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: ViscometryResult;
  isActive: boolean;
}

export interface ViscometryPlotDisplayOptions {
  showGrid: boolean;
  subMode: ViscometryPlotSubMode;
  showFitCurve: boolean;
  showRefMarker: boolean;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_VISCOMETRY_PLOT_OPTIONS: ViscometryPlotDisplayOptions = {
  showGrid: true,
  subMode: 'eta_vs_T',
  showFitCurve: true,
  showRefMarker: true,
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface ViscometryPlotSvgProps {
  series: readonly ViscometryPlotSeriesEntry[];
  options: ViscometryPlotDisplayOptions;
  onChangeOptions: (next: ViscometryPlotDisplayOptions) => void;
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

export const ViscometryPlotSvg = forwardRef<SVGSVGElement, ViscometryPlotSvgProps>(
  function ViscometryPlotSvg(
    { series, options, onChangeOptions, activeSampleName = 'viscosimetria' },
    forwardedRef,
  ) {
    const internalRef = useRef<SVGSVGElement>(null);
    useImperativeHandle(forwardedRef, () => internalRef.current!, []);
    const clipId = `visc-clip-${useId().replace(/:/g, '')}`;

    const [dragStartX, setDragStartX] = useState<number | null>(null);
    const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
    const [busyExport, setBusyExport] = useState<string | null>(null);

    const activeEntry =
      series.find((s) => s.isActive) ?? series[0] ?? null;
    const subMode = options.subMode;
    const isArrheniusView = subMode === 'arrhenius';

    // Verifica se há ao menos uma série com ajuste Arrhenius válido para o modo Arrhenius
    const hasAnyArrhenius = series.some(
      (s) => s.result.arrheniusValid && s.result.arrhenius !== null,
    );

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

      for (const entry of series) {
        if (isArrheniusView) {
          const arr = entry.result.arrhenius;
          if (entry.result.arrheniusValid && arr) {
            xs.push(...arr.invTemp1000K);
            ys.push(...arr.lnViscosityCp, ...arr.fitLnViscosityCp);
          } else {
            // Ainda assim exibe pontos linearizados quando possível
            for (const pt of entry.result.points) {
              if (pt.tempK > 0 && pt.dynamicViscosityCp > 0) {
                xs.push(1000 / pt.tempK);
                ys.push(Math.log(pt.dynamicViscosityCp));
              }
            }
          }
        } else {
          for (const pt of entry.result.points) {
            xs.push(pt.tempC);
            ys.push(pt.dynamicViscosityCp);
          }
          if (
            options.showFitCurve &&
            entry.result.arrheniusValid &&
            entry.result.arrhenius
          ) {
            xs.push(...entry.result.arrhenius.curveTempC);
            ys.push(...entry.result.arrhenius.curveViscosityCp);
          }
          if (
            options.showRefMarker &&
            entry.result.arrheniusValid &&
            entry.result.arrhenius
          ) {
            xs.push(entry.result.arrhenius.referenceTempC);
            ys.push(entry.result.arrhenius.etaAtRefTempCp);
          }
        }
      }

      if (xs.length === 0 || ys.length === 0) {
        return {
          xDomain: [0, 100] as [number, number],
          yDomainBase: [0, 100] as [number, number],
        };
      }

      let xMin = Math.min(...xs);
      let xMax = Math.max(...xs);
      let yMin = Math.min(...ys);
      let yMax = Math.max(...ys);

      if (xMax - xMin < 1e-6) {
        const pad = isArrheniusView ? 0.05 : 1.0;
        xMin -= pad;
        xMax += pad;
      } else {
        const xPad = (xMax - xMin) * 0.08;
        xMin -= xPad;
        xMax += xPad;
      }

      if (yMax - yMin < 1e-6) {
        const pad = Math.max(Math.abs(yMax) * 0.15, 1.0);
        yMin = isArrheniusView ? yMin - pad : Math.max(0, yMin - pad);
        yMax += pad;
      } else {
        const yPad = (yMax - yMin) * 0.12;
        yMin = isArrheniusView ? yMin - yPad : Math.max(0, yMin - yPad * 0.6);
        yMax += yPad;
      }

      const effXMin = options.axisLimits.xMin ?? xMin;
      const effXMax = options.axisLimits.xMax ?? xMax;
      const effYMin = options.axisLimits.yMin ?? yMin;
      const effYMax = options.axisLimits.yMax ?? yMax;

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
    }, [series, isArrheniusView, options.showFitCurve, options.showRefMarker, options.axisLimits]);

    // Layout anticolisão integrado a src/core/plot/ (com headroom automático se necessário)
    const layout = useMemo(() => {
      const computePass = (yDomain: [number, number]) => {
        const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
        const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);

        const grid = createOccupancyGrid(plotWidth, plotHeight);
        const bounds = { width: plotWidth, height: plotHeight };

        // Marca curvas e pontos no occupancy grid
        for (const entry of series) {
          if (isArrheniusView) {
            const arr = entry.result.arrhenius;
            if (entry.result.arrheniusValid && arr) {
              for (let i = 0; i < arr.invTemp1000K.length; i += 1) {
                grid.markPoint(
                  xScale(arr.invTemp1000K[i]),
                  yScale(arr.lnViscosityCp[i]),
                  7,
                );
              }
              const fitPts: GridPoint[] = arr.invTemp1000K.map((x, i) => ({
                x: xScale(x),
                y: yScale(arr.fitLnViscosityCp[i]),
              }));
              grid.markPolyline(fitPts, 1, 4);
            } else {
              for (const p of entry.result.points) {
                if (p.tempK > 0 && p.dynamicViscosityCp > 0) {
                  grid.markPoint(
                    xScale(1000 / p.tempK),
                    yScale(Math.log(p.dynamicViscosityCp)),
                    7,
                  );
                }
              }
            }
          } else {
            for (const p of entry.result.points) {
              grid.markPoint(xScale(p.tempC), yScale(p.dynamicViscosityCp), 8);
            }
            if (
              options.showFitCurve &&
              entry.result.arrheniusValid &&
              entry.result.arrhenius
            ) {
              const curvePts: GridPoint[] = entry.result.arrhenius.curveTempC.map(
                (tC, i) => ({
                  x: xScale(tC),
                  y: yScale(entry.result.arrhenius!.curveViscosityCp[i]),
                }),
              );
              grid.markPolyline(curvePts, 1, 4);
            }
          }
        }

        // Caixa de legenda (quando >= 2 amostras ou há outliers)
        const hasAnyOutliers = series.some(
          (s) => s.result.outlierIndices.length > 0,
        );
        const legendRows: Array<{ label: string; color: string; isOutlierKey?: boolean }> =
          series.map((s) => ({
            label: truncateLabel(s.name, 26),
            color: s.color,
          }));
        if (!isArrheniusView && hasAnyOutliers) {
          legendRows.push({
            label: 'Outlier (MAD/Z)',
            color: '#dc2626',
            isOutlierKey: true,
          });
        }

        let legendBox: ReturnType<typeof placeFloatingBox> | null = null;
        if (legendRows.length > 1 || series.length > 1) {
          const maxTextW = Math.max(
            ...legendRows.map((r) => estimateLabelWidth(r.label, 11)),
          );
          const boxW = Math.min(250, Math.max(130, maxTextW + 36));
          const boxH = legendRows.length * 18 + 14;
          const preferredOrder: LegendCorner[] = isArrheniusView
            ? ['top-left', 'bottom-right', 'top-right', 'bottom-left']
            : ['top-right', 'bottom-left', 'top-left', 'bottom-right'];

          legendBox = placeFloatingBox(
            grid,
            { width: boxW, height: boxH },
            bounds,
            { preferredOrder, margin: 10 },
          );
        }

        // Caixa resumo de Arrhenius no modo Arrhenius
        let arrheniusBox: ReturnType<typeof placeFloatingBox> | null = null;
        if (
          isArrheniusView &&
          activeEntry?.result.arrheniusValid &&
          activeEntry.result.arrhenius
        ) {
          const boxW = 205;
          const boxH = 66;
          arrheniusBox = placeFloatingBox(
            grid,
            { width: boxW, height: boxH },
            bounds,
            {
              preferredOrder: [
                'bottom-right',
                'top-left',
                'bottom-left',
                'top-right',
              ],
              margin: 10,
            },
          );
        }

        // Rótulo inteligente para η(T_ref) no modo η vs T
        const smartInputs: SmartLabelInput[] = [];
        if (
          !isArrheniusView &&
          options.showRefMarker &&
          activeEntry?.result.arrheniusValid &&
          activeEntry.result.arrhenius
        ) {
          const a = activeEntry.result.arrhenius;
          const rx = xScale(a.referenceTempC);
          const ry = yScale(a.etaAtRefTempCp);
          if (rx >= 0 && rx <= plotWidth && ry >= 0 && ry <= plotHeight) {
            const labelText = `η(${fmtPt(a.referenceTempC, 1)} °C) = ${fmtPt(a.etaAtRefTempCp, 1)} cP`;
            smartInputs.push({
              id: 'ref-temp-marker',
              text: labelText,
              anchorX: rx,
              anchorY: ry,
              preferredSide: 'top',
              priority: 10,
              width: estimateLabelWidth(labelText, 10.5) + 14,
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
          legendBox,
          legendRows,
          arrheniusBox,
          smartLabels,
          needsHeadroom:
            Boolean(legendBox?.needsHeadroom) ||
            Boolean(arrheniusBox?.needsHeadroom),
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
      series,
      isArrheniusView,
      options.showFitCurve,
      options.showRefMarker,
      options.axisLimits.yMax,
      activeEntry,
    ]);

    const { xScale, yScale, legendBox, legendRows, arrheniusBox, smartLabels } =
      layout;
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
      const base = sanitizeFileNameBase(activeSampleName, 'viscosimetria');
      exportSvgFile(internalRef.current, {
        widthMm: 150,
        heightMm: 100,
        fileName: `${base}_${subMode}.svg`,
      });
    };

    const handleQuickPng = async (dpi: 300 | 600) => {
      if (!internalRef.current) return;
      setBusyExport(`png-${dpi}`);
      try {
        const base = sanitizeFileNameBase(activeSampleName, 'viscosimetria');
        await exportPngFile(internalRef.current, {
          widthMm: 150,
          heightMm: 100,
          dpi,
          fileName: `${base}_${subMode}_${dpi}dpi.png`,
        });
      } finally {
        setBusyExport(null);
      }
    };

    return (
      <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        {/* Barra superior de submodos e ações rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
            <button
              type="button"
              onClick={() =>
                onChangeOptions({
                  ...options,
                  subMode: 'eta_vs_T',
                  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
                })
              }
              className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                subMode === 'eta_vs_T'
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              η vs T (°C)
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeOptions({
                  ...options,
                  subMode: 'arrhenius',
                  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
                })
              }
              className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                subMode === 'arrhenius'
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Arrhenius: ln(η) vs 1000/T
            </button>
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

        {/* Alerta suave no modo Arrhenius quando ensaio for isotérmico */}
        {isArrheniusView && !hasAnyArrhenius && (
          <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            Ajuste linear de Arrhenius desabilitado (requer N ≥ 3 e ΔT ≥ 5 °C com Eₐ &gt; 0). Exibindo apenas os pontos experimentais em coordenadas ln(η) vs 1000/T.
          </div>
        )}

        {/* Área do Gráfico SVG */}
        <div className="overflow-hidden rounded-md border border-slate-200/70 bg-white dark:border-slate-800">
          <svg
            ref={internalRef}
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="block h-auto w-full select-none"
            style={{ fontFamily: FONT_FAMILY }}
            role="img"
            aria-label={
              isArrheniusView
                ? 'Gráfico de Arrhenius ln(η) vs 1000/T'
                : 'Gráfico de Viscosidade Dinâmica η vs Temperatura T'
            }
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

            {/* Título opcional */}
            {hasTitle && (
              <SciText
                x={margin.left + plotWidth / 2}
                y={22}
                textAnchor="middle"
                fontSize={14}
                fontWeight={600}
                fill="#0f172a"
                text={options.title}
              />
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
                      {fmtLinearTick(t, xSpan)}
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
                      {fmtLinearTick(t, ySpan)}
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
                text={
                  isArrheniusView
                    ? '1000 / T (K⁻¹)'
                    : 'Temperatura, T (°C)'
                }
              />

              {/* Rótulo do Eixo Y */}
              <SciText
                transform={`translate(-54, ${plotHeight / 2}) rotate(-90)`}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill="#0f172a"
                text={
                  isArrheniusView
                    ? 'ln(η / cP)'
                    : 'Viscosidade Dinâmica, η (cP)'
                }
              />

              {/* Área recortada das curvas e pontos */}
              <g clipPath={`url(#${clipId})`}>
                {series.map((entry) => {
                  const res = entry.result;
                  const arr = res.arrhenius;
                  const opacity = entry.isActive ? 1 : 0.72;

                  if (isArrheniusView) {
                    const pts =
                      res.arrheniusValid && arr
                        ? arr.invTemp1000K.map((x, i) => ({
                            x,
                            y: arr.lnViscosityCp[i],
                            isOutlier: false,
                          }))
                        : res.points
                            .filter((p) => p.tempK > 0 && p.dynamicViscosityCp > 0)
                            .map((p) => ({
                              x: 1000 / p.tempK,
                              y: Math.log(p.dynamicViscosityCp),
                              isOutlier: p.isOutlier,
                            }));

                    const fitPath =
                      res.arrheniusValid && arr && arr.invTemp1000K.length >= 2
                        ? arr.invTemp1000K
                            .map(
                              (x, i) =>
                                `${i === 0 ? 'M' : 'L'} ${xScale(x).toFixed(2)} ${yScale(arr.fitLnViscosityCp[i]).toFixed(2)}`,
                            )
                            .join(' ')
                        : null;

                    return (
                      <g key={entry.id} opacity={opacity}>
                        {fitPath && (
                          <path
                            d={fitPath}
                            fill="none"
                            stroke={entry.color}
                            strokeWidth={entry.isActive ? 2.2 : 1.7}
                          />
                        )}
                        {pts.map((p, idx) => (
                          <circle
                            key={`${entry.id}-ap-${idx}`}
                            cx={xScale(p.x)}
                            cy={yScale(p.y)}
                            r={entry.isActive ? 4.4 : 3.6}
                            fill={entry.color}
                            stroke="#ffffff"
                            strokeWidth={1.3}
                          />
                        ))}
                      </g>
                    );
                  }

                  // Modo η vs T (°C)
                  const curvePath =
                    options.showFitCurve &&
                    res.arrheniusValid &&
                    arr &&
                    arr.curveTempC.length >= 2
                      ? arr.curveTempC
                          .map(
                            (tC, i) =>
                              `${i === 0 ? 'M' : 'L'} ${xScale(tC).toFixed(2)} ${yScale(arr.curveViscosityCp[i]).toFixed(2)}`,
                          )
                          .join(' ')
                      : null;

                  return (
                    <g key={entry.id} opacity={opacity}>
                      {curvePath && (
                        <path
                          d={curvePath}
                          fill="none"
                          stroke={entry.color}
                          strokeWidth={entry.isActive ? 2.1 : 1.6}
                        />
                      )}

                      {res.points.map((pt) => {
                        const cx = xScale(pt.tempC);
                        const cy = yScale(pt.dynamicViscosityCp);
                        return (
                          <g key={`${entry.id}-pt-${pt.index}`}>
                            {pt.isOutlier && (
                              <circle
                                cx={cx}
                                cy={cy}
                                r={9}
                                fill="none"
                                stroke="#dc2626"
                                strokeWidth={1.8}
                                strokeDasharray="3 2"
                              />
                            )}
                            <circle
                              cx={cx}
                              cy={cy}
                              r={entry.isActive ? 4.5 : 3.7}
                              fill={pt.isOutlier ? '#f59e0b' : entry.color}
                              stroke={pt.isOutlier ? '#dc2626' : '#ffffff'}
                              strokeWidth={1.4}
                            />
                          </g>
                        );
                      })}

                      {/* Marcador de η(T_ref) na série ativa */}
                      {entry.isActive &&
                        options.showRefMarker &&
                        res.arrheniusValid &&
                        arr && (
                          <g>
                            <line
                              x1={xScale(arr.referenceTempC)}
                              x2={xScale(arr.referenceTempC)}
                              y1={yScale(arr.etaAtRefTempCp)}
                              y2={plotHeight}
                              stroke="#0284c7"
                              strokeWidth={1.1}
                              strokeDasharray="4 3"
                            />
                            <circle
                              cx={xScale(arr.referenceTempC)}
                              cy={yScale(arr.etaAtRefTempCp)}
                              r={5.5}
                              fill="#ffffff"
                              stroke="#0284c7"
                              strokeWidth={2.2}
                            />
                          </g>
                        )}
                    </g>
                  );
                })}

                {/* Rótulos inteligentes (η em T_ref) */}
                {smartLabels.map((lbl) => (
                  <g key={lbl.id}>
                    {lbl.leaderLine && (
                      <line
                        x1={lbl.leaderLine.x1}
                        y1={lbl.leaderLine.y1}
                        x2={lbl.leaderLine.x2}
                        y2={lbl.leaderLine.y2}
                        stroke="#0284c7"
                        strokeWidth={1}
                        strokeDasharray="2 2"
                      />
                    )}
                    <LabelPill
                      x={lbl.x}
                      y={lbl.y}
                      width={lbl.width}
                      height={lbl.height}
                      stroke="#0284c7"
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

                {/* Caixa resumo de Arrhenius */}
                {arrheniusBox &&
                  activeEntry?.result.arrheniusValid &&
                  activeEntry.result.arrhenius && (
                    <g
                      transform={`translate(${arrheniusBox.x}, ${arrheniusBox.y})`}
                    >
                      <rect
                        width={arrheniusBox.width}
                        height={arrheniusBox.height}
                        rx={5}
                        fill="#ffffff"
                        fillOpacity={0.94}
                        stroke="#cbd5e1"
                        strokeWidth={1}
                      />
                      <SciText
                        x={10}
                        y={18}
                        fontSize={11}
                        fontWeight={600}
                        fill="#0f172a"
                        text={`E_a = ${fmtPt(activeEntry.result.arrhenius.activationEnergyKjMol, 2)} kJ/mol`}
                      />
                      <SciText
                        x={10}
                        y={36}
                        fontSize={10.5}
                        fill="#334155"
                        text={`η_0 = ${fmtSciPt(activeEntry.result.arrhenius.preExponentialEta0Cp)} cP`}
                      />
                      <SciText
                        x={10}
                        y={53}
                        fontSize={10.5}
                        fill="#334155"
                        text={`R^2 = ${fmtPt(activeEntry.result.arrhenius.r2, 4)}`}
                      />
                    </g>
                  )}

                {/* Legenda multi-amostra / outliers */}
                {legendBox && (
                  <g
                    transform={`translate(${legendBox.x}, ${legendBox.y})`}
                  >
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
                          {row.isOutlierKey ? (
                            <circle
                              cx={13}
                              cy={cy}
                              r={5}
                              fill="#f59e0b"
                              stroke="#dc2626"
                              strokeWidth={1.6}
                              strokeDasharray="2 1.5"
                            />
                          ) : (
                            <circle
                              cx={13}
                              cy={cy}
                              r={4.2}
                              fill={row.color}
                            />
                          )}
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
          Dica: clique e arraste horizontalmente sobre o gráfico para dar zoom no eixo X.
        </p>
      </div>
    );
  },
);
