import { scaleLinear } from 'd3-scale';
import type { LinearFitResult } from '../../core/types/index.ts';
import type { StrainUnit } from '../../core/units/index.ts';

export interface ResidualsPlotSvgProps {
  elasticFit: LinearFitResult;
  strainUnit: StrainUnit;
  isDark?: boolean;
}

const WIDTH = 440;
const HEIGHT = 195;
const MARGIN = { top: 14, right: 16, bottom: 40, left: 56 };
const INNER_W = WIDTH - MARGIN.left - MARGIN.right;
const INNER_H = HEIGHT - MARGIN.top - MARGIN.bottom;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function formatAxisTick(value: number, span: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  if (span < 0.01) return value.toFixed(4).replace('.', ',');
  if (span < 0.1) return value.toFixed(3).replace('.', ',');
  if (span < 2) return value.toFixed(2).replace('.', ',');
  return value.toFixed(1).replace('.', ',');
}

/**
 * Mini gráfico SVG em `d3-scale` dos resíduos do ajuste elástico (`yObservado - yPredito`),
 * acompanhando automaticamente o tema claro ou escuro da interface.
 */
export function ResidualsPlotSvg({
  elasticFit,
  strainUnit,
  isDark = false,
}: ResidualsPlotSvgProps) {
  const factor = strainUnit === '%' ? 100 : 1;
  const xs = elasticFit.residuals.map((r) => r.x * factor);
  const ys = elasticFit.residuals.map((r) => r.residual);

  const xMin = Math.min(...xs);
  let xMax = Math.max(...xs);
  if (xMax <= xMin) xMax = xMin + 1;

  const maxAbsRes = Math.max(...ys.map((v) => Math.abs(v)), 1e-6);
  const yLimit = maxAbsRes * 1.25;

  const xScale = scaleLinear()
    .domain([xMin, xMax])
    .range([MARGIN.left, MARGIN.left + INNER_W]);

  const yScale = scaleLinear()
    .domain([-yLimit, yLimit])
    .range([MARGIN.top + INNER_H, MARGIN.top]);

  const xTicks = xScale.ticks(5);
  const yTicks = yScale.ticks(5);
  const xSpan = xMax - xMin;
  const ySpan = 2 * yLimit;
  const zeroY = yScale(0);

  const palette = isDark
    ? {
        bg: '#111827',
        frame: '#475569',
        zeroLine: '#64748b',
        stem: '#0284c7',
        dotFill: '#38bdf8',
        dotStroke: '#111827',
        tickText: '#cbd5e1',
        axisText: '#f1f5f9',
      }
    : {
        bg: '#ffffff',
        frame: '#0f172a',
        zeroLine: '#64748b',
        stem: '#93c5fd',
        dotFill: '#1d4ed8',
        dotStroke: '#ffffff',
        tickText: '#334155',
        axisText: '#0f172a',
      };

  return (
    <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          Resíduos do Ajuste Elástico
        </h3>
        <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
          σ<sub>obs</sub> − σ<sub>pred</sub> (MPa)
        </span>
      </div>

      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Gráfico de resíduos do ajuste linear elástico"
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
        <rect
          data-export-bg="true"
          x={0}
          y={0}
          width={WIDTH}
          height={HEIGHT}
          fill={palette.bg}
        />

        {/* Linha horizontal tracejada em zero */}
        <line
          x1={MARGIN.left}
          y1={zeroY}
          x2={MARGIN.left + INNER_W}
          y2={zeroY}
          stroke={palette.zeroLine}
          strokeWidth={1}
          strokeDasharray="4 3"
        />

        {/* Hastes e pontos dos resíduos */}
        {elasticFit.residuals.map((pt, idx) => {
          const px = xScale(pt.x * factor);
          const py = yScale(pt.residual);
          return (
            <g key={idx}>
              <line
                x1={px}
                y1={zeroY}
                x2={px}
                y2={py}
                stroke={palette.stem}
                strokeWidth={1}
              />
              <circle
                cx={px}
                cy={py}
                r={2.5}
                fill={palette.dotFill}
                stroke={palette.dotStroke}
                strokeWidth={0.75}
              />
            </g>
          );
        })}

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

        {/* Ticks internos */}
        {xTicks.map((t) => {
          const px = xScale(t);
          return (
            <g key={`rx-${t}`}>
              <line
                x1={px}
                y1={MARGIN.top + INNER_H}
                x2={px}
                y2={MARGIN.top + INNER_H - 4}
                stroke={palette.frame}
                strokeWidth={0.9}
              />
              <line
                x1={px}
                y1={MARGIN.top}
                x2={px}
                y2={MARGIN.top + 4}
                stroke={palette.frame}
                strokeWidth={0.9}
              />
              <text
                x={px}
                y={MARGIN.top + INNER_H + 14}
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
            <g key={`ry-${t}`}>
              <line
                x1={MARGIN.left}
                y1={py}
                x2={MARGIN.left + 4}
                y2={py}
                stroke={palette.frame}
                strokeWidth={0.9}
              />
              <line
                x1={MARGIN.left + INNER_W}
                y1={py}
                x2={MARGIN.left + INNER_W - 4}
                y2={py}
                stroke={palette.frame}
                strokeWidth={0.9}
              />
              <text
                x={MARGIN.left - 6}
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
          y={HEIGHT - 8}
          textAnchor="middle"
          fill={palette.axisText}
          fontSize={10.5}
          fontWeight={600}
          style={{ fontFamily: FONT_FAMILY }}
        >
          Deformação no trecho ({strainUnit})
        </text>
        <text
          x={14}
          y={MARGIN.top + INNER_H / 2}
          textAnchor="middle"
          fill={palette.axisText}
          fontSize={10.5}
          fontWeight={600}
          transform={`rotate(-90 14 ${MARGIN.top + INNER_H / 2})`}
          style={{ fontFamily: FONT_FAMILY }}
        >
          Resíduo (MPa)
        </text>
      </svg>
    </div>
  );
}
