import { scaleLinear } from 'd3-scale';
import { SciText } from '../../core/plot/index.ts';
import type { HollomonFitResult } from '../../modules/tensile/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface HollomonDiagnosticsSvgProps {
  hollomonFit: HollomonFitResult;
  isDark?: boolean;
}

const WIDTH = 440;
const HEIGHT = 210;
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
 * Painel de diagnóstico científico do modelo de encruamento de Hollomon (ASTM E646):
 * gráfico log–log experimental vs reta ajustada e gráfico de resíduos no espaço ln(σ_v),
 * ambos com suporte completo a tema claro e escuro.
 */
export function HollomonDiagnosticsSvg({
  hollomonFit,
  isDark = false,
}: HollomonDiagnosticsSvgProps) {
  const { logFit } = hollomonFit;
  const pts = logFit.residuals;

  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.yObserved);
  const resYs = pts.map((p) => p.residual);

  let xMin = Math.min(...xs);
  let xMax = Math.max(...xs);
  if (xMax <= xMin) {
    xMin -= 0.5;
    xMax += 0.5;
  }
  const xPad = (xMax - xMin) * 0.06;

  let yMin = Math.min(...ys, logFit.slope * xMin + logFit.intercept, logFit.slope * xMax + logFit.intercept);
  let yMax = Math.max(...ys, logFit.slope * xMin + logFit.intercept, logFit.slope * xMax + logFit.intercept);
  if (yMax <= yMin) {
    yMin -= 0.5;
    yMax += 0.5;
  }
  const yPad = (yMax - yMin) * 0.12;

  const logXScale = scaleLinear()
    .domain([xMin - xPad, xMax + xPad])
    .range([MARGIN.left, MARGIN.left + INNER_W]);
  const logYScale = scaleLinear()
    .domain([yMin - yPad, yMax + yPad])
    .range([MARGIN.top + INNER_H, MARGIN.top]);

  const maxAbsRes = Math.max(...resYs.map((v) => Math.abs(v)), 1e-6);
  const resLimit = maxAbsRes * 1.25;

  const resXScale = scaleLinear()
    .domain([xMin - xPad, xMax + xPad])
    .range([MARGIN.left, MARGIN.left + INNER_W]);
  const resYScale = scaleLinear()
    .domain([-resLimit, resLimit])
    .range([MARGIN.top + INNER_H, MARGIN.top]);

  const logXTicks = logXScale.ticks(5);
  const logYTicks = logYScale.ticks(5);
  const resXTicks = resXScale.ticks(5);
  const resYTicks = resYScale.ticks(5);

  const logXDomain = logXScale.domain();
  const logYDomain = logYScale.domain();
  const logXSpan = logXDomain[1] - logXDomain[0];
  const logYSpan = logYDomain[1] - logYDomain[0];
  const resYSpan = 2 * resLimit;
  const zeroY = resYScale(0);

  const fitY1 = logFit.slope * xMin + logFit.intercept;
  const fitY2 = logFit.slope * xMax + logFit.intercept;

  const palette = isDark
    ? {
        bg: '#111827',
        frame: '#475569',
        zeroLine: '#64748b',
        grid: '#1e293b',
        fitLine: '#a78bfa',
        dotFill: '#2dd4bf',
        dotStroke: '#111827',
        stem: '#7c3aed',
        resDotFill: '#c4b5fd',
        resDotStroke: '#111827',
        boxBg: '#1e293b',
        boxBorder: '#334155',
        tickText: '#cbd5e1',
        axisText: '#f1f5f9',
      }
    : {
        bg: '#ffffff',
        frame: '#0f172a',
        zeroLine: '#64748b',
        grid: '#f1f5f9',
        fitLine: '#7c3aed',
        dotFill: '#0f766e',
        dotStroke: '#ffffff',
        stem: '#c4b5fd',
        resDotFill: '#6d28d9',
        resDotStroke: '#ffffff',
        boxBg: '#f8fafc',
        boxBorder: '#cbd5e1',
        tickText: '#334155',
        axisText: '#0f172a',
      };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {/* Gráfico Log-Log de Hollomon */}
      <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Ajuste Log–Log de Hollomon (ASTM E646)
          </h3>
          <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {hollomonFit.pointCount} pontos
          </span>
        </div>

        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="Gráfico log-log de Hollomon ln(sigma_v) versus ln(epsilon_v)"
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

          {/* Reta ajustada ln K + n ln eps_v */}
          <line
            x1={logXScale(xMin)}
            y1={logYScale(fitY1)}
            x2={logXScale(xMax)}
            y2={logYScale(fitY2)}
            stroke={palette.fitLine}
            strokeWidth={2}
          />

          {/* Pontos experimentais em espaço log-log */}
          {pts.map((pt, idx) => (
            <circle
              key={`hl-${idx}`}
              cx={logXScale(pt.x)}
              cy={logYScale(pt.yObserved)}
              r={pts.length > 80 ? 2 : 2.6}
              fill={palette.dotFill}
              stroke={palette.dotStroke}
              strokeWidth={0.7}
            />
          ))}

          {/* Caixa de anotação n, K, R² */}
          <g>
            <rect
              x={MARGIN.left + 10}
              y={MARGIN.top + 8}
              width={168}
              height={48}
              rx={3}
              fill={palette.boxBg}
              fillOpacity={0.94}
              stroke={palette.boxBorder}
              strokeWidth={0.8}
            />
            <text
              x={MARGIN.left + 17}
              y={MARGIN.top + 22}
              fill={palette.axisText}
              fontSize={9.5}
              fontWeight={600}
              style={{ fontFamily: FONT_FAMILY }}
            >
              n = {formatDisplayNumber(hollomonFit.n, 4)} ±{' '}
              {formatDisplayNumber(hollomonFit.nStandardError, 4)}
            </text>
            <text
              x={MARGIN.left + 17}
              y={MARGIN.top + 35}
              fill={palette.tickText}
              fontSize={9.5}
              style={{ fontFamily: FONT_FAMILY }}
            >
              K = {formatDisplayNumber(hollomonFit.kMPa, 1)} MPa
            </text>
            <text
              x={MARGIN.left + 17}
              y={MARGIN.top + 48}
              fill={palette.tickText}
              fontSize={9.5}
              style={{ fontFamily: FONT_FAMILY }}
            >
              R² = {formatDisplayNumber(hollomonFit.r2, 5)}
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

          {logXTicks.map((t) => {
            const px = logXScale(t);
            return (
              <g key={`hlx-${t}`}>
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
                  {formatAxisTick(t, logXSpan)}
                </text>
              </g>
            );
          })}

          {logYTicks.map((t) => {
            const py = logYScale(t);
            return (
              <g key={`hly-${t}`}>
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
                  {formatAxisTick(t, logYSpan)}
                </text>
              </g>
            );
          })}

          <SciText
            text={hollomonFit.strainBasis === 'plastic' ? 'ln(ε_{p})' : 'ln(ε_{v})'}
            x={MARGIN.left + INNER_W / 2}
            y={HEIGHT - 8}
            textAnchor="middle"
            fill={palette.axisText}
            fontSize={10.5}
            fontWeight={600}
            style={{ fontFamily: FONT_FAMILY }}
          />
          <SciText
            text="ln(σ_v / MPa)"
            x={14}
            y={MARGIN.top + INNER_H / 2}
            textAnchor="middle"
            fill={palette.axisText}
            fontSize={10.5}
            fontWeight={600}
            transform={`rotate(-90 14 ${MARGIN.top + INNER_H / 2})`}
            style={{ fontFamily: FONT_FAMILY }}
          />
        </svg>
      </div>

      {/* Gráfico de Resíduos de Hollomon */}
      <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Resíduos de Hollomon (ln σ<sub>v</sub>)
          </h3>
          <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            RMSE: {formatDisplayNumber(hollomonFit.rmseLog, 4)}
          </span>
        </div>

        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="Gráfico de resíduos do ajuste de Hollomon no espaço logarítmico"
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
          {pts.map((pt, idx) => {
            const px = resXScale(pt.x);
            const py = resYScale(pt.residual);
            return (
              <g key={`hr-${idx}`}>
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
                  fill={palette.resDotFill}
                  stroke={palette.resDotStroke}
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

          {resXTicks.map((t) => {
            const px = resXScale(t);
            return (
              <g key={`hrx-${t}`}>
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
                  {formatAxisTick(t, logXSpan)}
                </text>
              </g>
            );
          })}

          {resYTicks.map((t) => {
            const py = resYScale(t);
            return (
              <g key={`hry-${t}`}>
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
                  {formatAxisTick(t, resYSpan)}
                </text>
              </g>
            );
          })}

          <SciText
            text={hollomonFit.strainBasis === 'plastic' ? 'ln(ε_{p})' : 'ln(ε_{v})'}
            x={MARGIN.left + INNER_W / 2}
            y={HEIGHT - 8}
            textAnchor="middle"
            fill={palette.axisText}
            fontSize={10.5}
            fontWeight={600}
            style={{ fontFamily: FONT_FAMILY }}
          />
          <SciText
            text="Resíduo ln(σ_v)"
            x={14}
            y={MARGIN.top + INNER_H / 2}
            textAnchor="middle"
            fill={palette.axisText}
            fontSize={10.5}
            fontWeight={600}
            transform={`rotate(-90 14 ${MARGIN.top + INNER_H / 2})`}
            style={{ fontFamily: FONT_FAMILY }}
          />
        </svg>
      </div>
    </div>
  );
}
