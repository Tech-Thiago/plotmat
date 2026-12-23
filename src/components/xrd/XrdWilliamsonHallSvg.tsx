import { scaleLinear } from 'd3-scale';
import { Info } from 'lucide-react';
import { useId, useMemo } from 'react';
import {
  createOccupancyGrid,
  LabelPill,
  placeFloatingBox,
  placeSmartLabels,
  SciText,
  type SmartLabelInput,
} from '../../core/plot/index.ts';
import type { XrdWilliamsonHallResult } from '../../modules/xrd/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface XrdWilliamsonHallSvgProps {
  williamsonHall: XrdWilliamsonHallResult;
  isDark?: boolean;
}

const WIDTH = 560;
const HEIGHT = 275;
const MARGIN = { top: 18, right: 20, bottom: 46, left: 64 };
const INNER_W = WIDTH - MARGIN.left - MARGIN.right;
const INNER_H = HEIGHT - MARGIN.top - MARGIN.bottom;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function formatAxisTick(value: number, span: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  if (span < 0.005) return value.toFixed(4).replace('.', ',');
  if (span < 0.05) return value.toFixed(3).replace('.', ',');
  if (span < 1) return value.toFixed(2).replace('.', ',');
  return value.toFixed(1).replace('.', ',');
}

/**
 * Gráfico SVG compacto de Williamson-Hall (4·sinθ vs. β·cosθ) com pontos experimentais,
 * reta ajustada por mínimos quadrados e painel resumo de D_WH, ε e R².
 */
export function XrdWilliamsonHallSvg({
  williamsonHall,
  isDark = false,
}: XrdWilliamsonHallSvgProps) {
  const clipId = useId();

  const layout = useMemo(() => {
    if (!williamsonHall.applicable) return null;
    const { points, fitLine } = williamsonHall;
    const xs = points.map((p) => p.fourSinTheta);
    const ys = points.map((p) => p.betaCosTheta);
    const lineYs = fitLine.map((p) => p.y);

    let xMin = Math.min(...xs);
    let xMax = Math.max(...xs);
    if (xMax <= xMin) {
      xMin -= 0.2;
      xMax += 0.2;
    }
    const xPad = (xMax - xMin) * 0.1;

    let yMin = Math.min(...ys, ...lineYs);
    let yMax = Math.max(...ys, ...lineYs);
    if (yMax <= yMin) {
      yMin -= 0.001;
      yMax += 0.001;
    }
    const yPad = (yMax - yMin) * 0.16;

    const xScale = scaleLinear()
      .domain([Math.max(0, xMin - xPad), xMax + xPad])
      .range([MARGIN.left, MARGIN.left + INNER_W]);
    const yScale = scaleLinear()
      .domain([Math.max(0, yMin - yPad), yMax + yPad])
      .range([MARGIN.top + INNER_H, MARGIN.top]);

    const grid = createOccupancyGrid(INNER_W, INNER_H, 4);
    if (fitLine.length >= 2) {
      grid.markPolyline(
        [
          {
            x: xScale(fitLine[0].x) - MARGIN.left,
            y: yScale(fitLine[0].y) - MARGIN.top,
          },
          {
            x: xScale(fitLine[fitLine.length - 1].x) - MARGIN.left,
            y: yScale(fitLine[fitLine.length - 1].y) - MARGIN.top,
          },
        ],
        100,
        4,
      );
    }
    for (const pt of points) {
      grid.markPoint(
        xScale(pt.fourSinTheta) - MARGIN.left,
        yScale(pt.betaCosTheta) - MARGIN.top,
        6,
        140,
      );
    }

    const summaryBox = placeFloatingBox(
      grid,
      { width: 185, height: 52 },
      { width: INNER_W, height: INNER_H },
      {
        preferredOrder: ['top-left', 'bottom-right', 'top-right', 'bottom-left'],
        margin: 8,
      },
    );

    const labelInputs: SmartLabelInput[] = points.map((pt, idx) => ({
      id: `wh-${idx}`,
      text: `${formatDisplayNumber(pt.twoThetaDeg, 1)}°`,
      anchorX: xScale(pt.fourSinTheta) - MARGIN.left,
      anchorY: yScale(pt.betaCosTheta) - MARGIN.top,
      priority: 50 - idx,
      fontSize: 9,
      preferredSide: 'top',
      minOffsetPx: 12,
      maxOffsetPx: 38,
    }));

    const smartLabels = placeSmartLabels(
      grid,
      labelInputs,
      { width: INNER_W, height: INNER_H },
      { margin: 4, leaderThresholdPx: 14 },
    );

    return {
      xScale,
      yScale,
      xTicks: xScale.ticks(6),
      yTicks: yScale.ticks(5),
      xSpan: xScale.domain()[1] - xScale.domain()[0],
      ySpan: yScale.domain()[1] - yScale.domain()[0],
      summaryBox,
      smartLabels,
    };
  }, [williamsonHall]);

  if (!williamsonHall.applicable || !layout) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#1A2234]/50">
        <Info
          className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-sky-400"
          aria-hidden="true"
        />
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Análise de Williamson-Hall não aplicável
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {williamsonHall.reason ??
              'São necessários pelo menos 3 picos bem ajustados (R² ≥ 0,95) e intercepto positivo para separar tamanho de cristalito e microdeformação.'}
          </p>
        </div>
      </div>
    );
  }

  const { points, fitLine } = williamsonHall;
  const { xScale, yScale, xTicks, yTicks, xSpan, ySpan, summaryBox, smartLabels } =
    layout;

  const palette = isDark
    ? {
        bg: '#111827',
        frame: '#475569',
        grid: '#1e293b',
        fitLine: '#38bdf8',
        dotFill: '#2dd4bf',
        dotStroke: '#111827',
        boxBg: '#1e293b',
        boxBorder: '#334155',
        tickText: '#cbd5e1',
        axisText: '#f1f5f9',
      }
    : {
        bg: '#ffffff',
        frame: '#0f172a',
        grid: '#f1f5f9',
        fitLine: '#2563eb',
        dotFill: '#0f766e',
        dotStroke: '#ffffff',
        boxBg: '#f8fafc',
        boxBorder: '#cbd5e1',
        tickText: '#334155',
        axisText: '#0f172a',
      };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Gráfico de Williamson-Hall (β·cosθ vs. 4·sinθ)
          </h3>
          <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {williamsonHall.pointCount} picos
          </span>
        </div>

        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="Gráfico de Williamson-Hall beta cos theta versus 4 sin theta"
          style={{
            width: '100%',
            height: 'auto',
            display: 'block',
            borderRadius: '4px',
            backgroundColor: palette.bg,
            fontFamily: FONT_FAMILY,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={MARGIN.left} y={MARGIN.top} width={INNER_W} height={INNER_H} />
            </clipPath>
          </defs>

          <rect
            data-export-bg="true"
            x={0}
            y={0}
            width={WIDTH}
            height={HEIGHT}
            fill={palette.bg}
          />

          {/* Grade discreta */}
          {xTicks.map((t) => (
            <line
              key={`whgx-${t}`}
              x1={xScale(t)}
              y1={MARGIN.top}
              x2={xScale(t)}
              y2={MARGIN.top + INNER_H}
              stroke={palette.grid}
              strokeWidth={0.9}
            />
          ))}
          {yTicks.map((t) => (
            <line
              key={`whgy-${t}`}
              x1={MARGIN.left}
              y1={yScale(t)}
              x2={MARGIN.left + INNER_W}
              y2={yScale(t)}
              stroke={palette.grid}
              strokeWidth={0.9}
            />
          ))}

          {/* Reta ajustada e pontos dentro do clipPath */}
          <g clipPath={`url(#${clipId})`}>
            {fitLine.length >= 2 && (
              <line
                x1={xScale(fitLine[0].x)}
                y1={yScale(fitLine[0].y)}
                x2={xScale(fitLine[fitLine.length - 1].x)}
                y2={yScale(fitLine[fitLine.length - 1].y)}
                stroke={palette.fitLine}
                strokeWidth={2}
              />
            )}

            {points.map((pt, idx) => (
              <circle
                key={`whpt-${idx}`}
                cx={xScale(pt.fourSinTheta)}
                cy={yScale(pt.betaCosTheta)}
                r={4}
                fill={palette.dotFill}
                stroke={palette.dotStroke}
                strokeWidth={1}
              />
            ))}
          </g>

          {/* Rótulos 2θ anticolisão fora do clipPath */}
          <g transform={`translate(${MARGIN.left}, ${MARGIN.top})`}>
            {smartLabels.map((lbl) => (
              <g key={lbl.id}>
                {lbl.leaderLine && (
                  <line
                    x1={lbl.leaderLine.x1}
                    y1={lbl.leaderLine.y1}
                    x2={lbl.leaderLine.x2}
                    y2={lbl.leaderLine.y2}
                    stroke={palette.tickText}
                    strokeWidth={0.8}
                    strokeDasharray="2 2"
                    strokeOpacity={0.7}
                  />
                )}
                <LabelPill
                  x={lbl.x}
                  y={lbl.y}
                  width={lbl.width}
                  height={lbl.height}
                  fill={palette.bg}
                  fillOpacity={0.88}
                />
                <text
                  x={lbl.textX}
                  y={lbl.textY}
                  textAnchor="middle"
                  fill={palette.tickText}
                  fontSize={9}
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  {lbl.text}
                </text>
              </g>
            ))}
          </g>

          {/* Caixa resumo posicionada adaptativamente fora do clipPath */}
          <g transform={`translate(${MARGIN.left + summaryBox.x}, ${MARGIN.top + summaryBox.y})`}>
            <rect
              x={0}
              y={0}
              width={summaryBox.width}
              height={summaryBox.height}
              rx={4}
              fill={palette.boxBg}
              fillOpacity={0.93}
              stroke={palette.boxBorder}
              strokeWidth={0.8}
            />
            <SciText
              text={`D_{WH} = ${formatDisplayNumber(williamsonHall.crystalliteSizeNm ?? 0, 2)} nm`}
              x={8}
              y={15}
              fill={palette.axisText}
              fontSize={10}
              fontWeight={600}
              style={{ fontFamily: FONT_FAMILY }}
            />
            <text
              x={8}
              y={29}
              fill={palette.tickText}
              fontSize={9.5}
              style={{ fontFamily: FONT_FAMILY }}
            >
              ε = {formatDisplayNumber(williamsonHall.microstrainPct ?? 0, 4)} %
            </text>
            <text
              x={8}
              y={43}
              fill={palette.tickText}
              fontSize={9.5}
              style={{ fontFamily: FONT_FAMILY }}
            >
              R² = {formatDisplayNumber(williamsonHall.r2 ?? 0, 4)}
            </text>
          </g>

          {/* Moldura fechada */}
          <rect
            x={MARGIN.left}
            y={MARGIN.top}
            width={INNER_W}
            height={INNER_H}
            fill="none"
            stroke={palette.frame}
            strokeWidth={1}
          />

          {xTicks.map((t) => {
            const px = xScale(t);
            return (
              <g key={`whx-${t}`}>
                <line
                  x1={px}
                  y1={MARGIN.top + INNER_H}
                  x2={px}
                  y2={MARGIN.top + INNER_H - 4}
                  stroke={palette.frame}
                  strokeWidth={0.9}
                />
                <text
                  x={px}
                  y={MARGIN.top + INNER_H + 15}
                  textAnchor="middle"
                  fill={palette.tickText}
                  fontSize={9.5}
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  {formatAxisTick(t, xSpan)}
                </text>
              </g>
            );
          })}

          {yTicks.map((t) => {
            const py = yScale(t);
            return (
              <g key={`why-${t}`}>
                <line
                  x1={MARGIN.left}
                  y1={py}
                  x2={MARGIN.left + 4}
                  y2={py}
                  stroke={palette.frame}
                  strokeWidth={0.9}
                />
                <text
                  x={MARGIN.left - 7}
                  y={py + 3}
                  textAnchor="end"
                  fill={palette.tickText}
                  fontSize={9.5}
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  {formatAxisTick(t, ySpan)}
                </text>
              </g>
            );
          })}

          <text
            x={MARGIN.left + INNER_W / 2}
            y={HEIGHT - 10}
            textAnchor="middle"
            fill={palette.axisText}
            fontSize={11}
            fontWeight={600}
            style={{ fontFamily: FONT_FAMILY }}
          >
            4·sin(θ)
          </text>
          <text
            x={16}
            y={MARGIN.top + INNER_H / 2}
            textAnchor="middle"
            fill={palette.axisText}
            fontSize={11}
            fontWeight={600}
            transform={`rotate(-90 16 ${MARGIN.top + INNER_H / 2})`}
            style={{ fontFamily: FONT_FAMILY }}
          >
            β·cos(θ) (rad)
          </text>
        </svg>
      </div>

      {/* Painel lateral de métricas Williamson-Hall */}
      <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          Parâmetros da Regressão
        </h4>
        <dl className="space-y-2.5 tabular-nums text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <dt className="text-slate-600 dark:text-slate-300">
              Cristalito (D<sub>WH</sub>)
            </dt>
            <dd className="font-semibold text-teal-700 dark:text-teal-400">
              {formatDisplayNumber(williamsonHall.crystalliteSizeNm ?? 0, 2)} nm
            </dd>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <dt className="text-slate-600 dark:text-slate-300">
              Microdeformação (ε)
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100">
              {formatDisplayNumber(williamsonHall.microstrainPct ?? 0, 4)} %
            </dd>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <dt className="text-slate-600 dark:text-slate-300">
              ε (adimensional)
            </dt>
            <dd className="font-medium text-slate-800 dark:text-slate-200">
              {formatDisplayNumber(williamsonHall.microstrain ?? 0, 6)}
            </dd>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
            <dt className="text-slate-600 dark:text-slate-300">
              Coeficiente R²
            </dt>
            <dd className="font-semibold text-blue-700 dark:text-sky-400">
              {formatDisplayNumber(williamsonHall.r2 ?? 0, 4)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-slate-600 dark:text-slate-300">
              Intercepto (Kλ / D)
            </dt>
            <dd className="font-medium text-slate-800 dark:text-slate-200">
              {formatDisplayNumber(williamsonHall.intercept ?? 0, 6)} rad
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
