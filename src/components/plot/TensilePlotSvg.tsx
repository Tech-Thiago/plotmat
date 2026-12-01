import { scaleLinear } from 'd3-scale';
import { forwardRef, useId, useRef, useState } from 'react';
import type { TensileParams, TensileResult } from '../../modules/tensile/index.ts';
import type { PlotDisplayOptions } from './PlotToolbar.tsx';

export interface TensilePlotSvgProps {
  result: TensileResult;
  params: TensileParams;
  displayOptions: PlotDisplayOptions;
  /** Retorna `[xMin, xMax]` em `mm/mm` no domínio do gráfico exibido. */
  onElasticRangeBrush: (nextRangeMmMm: [number, number]) => void;
  /** Título opcional exibido no topo do gráfico (`""` oculta o título). */
  title?: string;
  /** Rótulo personalizado na legenda para a curva principal. */
  legendLabel?: string;
  /** Tamanho base da fonte de publicação em pontos (`8` a `14 pt`, padrão `10`). */
  fontSizePt?: number;
  /** Largura física alvo em mm (ajusta proporção do `viewBox`). */
  widthMm?: number;
  /** Altura física alvo em mm (ajusta proporção do `viewBox`). */
  heightMm?: number;
}

const SVG_WIDTH = 760;
const DEFAULT_SVG_HEIGHT = 450;
const TICK_LEN = 5;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function buildPolylinePath(
  xs: readonly number[],
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
): string {
  if (xs.length === 0) return '';
  let d = '';
  for (let i = 0; i < xs.length; i += 1) {
    const px = xScale(xs[i]);
    const py = yScale(ys[i]);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    d +=
      i === 0
        ? `M${px.toFixed(2)},${py.toFixed(2)}`
        : `L${px.toFixed(2)},${py.toFixed(2)}`;
  }
  return d;
}

function formatTickValue(value: number, span: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  if (span < 0.01) return value.toFixed(4).replace('.', ',');
  if (span < 0.1) return value.toFixed(3).replace('.', ',');
  if (span < 2) return value.toFixed(2).replace('.', ',');
  if (span < 20) return value.toFixed(1).replace('.', ',');
  return Math.round(value).toString();
}

function formatOffsetSubscript(yieldOffset: number): string {
  const pct = Number((yieldOffset * 100).toFixed(2));
  return String(pct).replace('.', ',');
}

/**
 * Gráfico SVG científico de publicação para curva tensão × deformação,
 * com moldura fechada, ticks internos via `d3-scale`, seleção por arraste (brush),
 * inset opcional da região elástica e elementos internos 100% autossuficientes
 * para exportação vetorial e rasterizada (PNG/SVG/PDF).
 */
export const TensilePlotSvg = forwardRef<SVGSVGElement, TensilePlotSvgProps>(
  function TensilePlotSvg(
    {
      result,
      params,
      displayOptions,
      onElasticRangeBrush,
      title,
      legendLabel,
      fontSizePt = 10,
      widthMm,
      heightMm,
    },
    ref,
  ) {
    const clipId = useId();
    const insetClipId = useId();
    const overlayRef = useRef<SVGRectElement>(null);
    const [dragState, setDragState] = useState<{
      startSvgX: number;
      currentSvgX: number;
    } | null>(null);

    const hasValidDimensions =
      widthMm !== undefined &&
      heightMm !== undefined &&
      Number.isFinite(widthMm) &&
      Number.isFinite(heightMm) &&
      widthMm > 0 &&
      heightMm > 0;

    const svgHeight = hasValidDimensions
      ? Math.max(
          280,
          Math.min(920, Math.round(SVG_WIDTH * (heightMm / widthMm))),
        )
      : DEFAULT_SVG_HEIGHT;

    const fontScale = Math.max(0.75, Math.min(1.5, fontSizePt / 10));
    const tickFontSize = 11 * fontScale;
    const axisFontSize = 12.5 * fontScale;
    const titleFontSize = 12 * fontScale;
    const markerFontSize = 11 * fontScale;
    const legendFontSize = 10.5 * fontScale;

    const resolvedTitle =
      title !== undefined
        ? title.trim()
        : (result.processedSeries.name ?? 'Ensaio de Tração');

    const margin = {
      top: resolvedTitle.length > 0 ? Math.round(22 + 6 * fontScale) : 16,
      right: 24,
      bottom: Math.round(44 + 14 * fontScale),
      left: Math.round(58 + 16 * fontScale),
    };
    const innerWidth = SVG_WIDTH - margin.left - margin.right;
    const innerHeight = svgHeight - margin.top - margin.bottom;

    const factor = displayOptions.strainUnit === '%' ? 100 : 1;
    const xScaled = result.processedSeries.x.map((v) => v * factor);
    const yValues = result.processedSeries.y;
    const rawXScaled = result.rawSeries.x.map((v) => v * factor);
    const rawYValues = result.rawSeries.y;

    const showBackgroundRaw =
      displayOptions.showRawCurve &&
      (params.smoothing.enabled || params.toeCorrection);

    const allX = showBackgroundRaw ? [...xScaled, ...rawXScaled] : xScaled;
    const allY = showBackgroundRaw ? [...yValues, ...rawYValues] : yValues;

    const xMin = Math.min(...allX, 0);
    let xMax = Math.max(...allX);
    const yMin = Math.min(...allY, 0);
    let yMax = Math.max(...allY);

    if (xMax <= xMin) xMax = xMin + 1;
    if (yMax <= yMin) yMax = yMin + 1;

    const xPad = (xMax - xMin) * 0.04;
    const yPadTop = (yMax - yMin) * 0.09;
    const yPadBottom = yMin < 0 ? (yMax - yMin) * 0.04 : 0;

    const xScale = scaleLinear()
      .domain([xMin - (xMin < 0 ? xPad * 0.5 : 0), xMax + xPad])
      .range([margin.left, margin.left + innerWidth]);

    const yScale = scaleLinear()
      .domain([yMin - yPadBottom, yMax + yPadTop])
      .range([margin.top + innerHeight, margin.top]);

    const xTicks = xScale.ticks(7);
    const yTicks = yScale.ticks(6);
    const xDomain = xScale.domain();
    const yDomain = yScale.domain();
    const xSpan = xDomain[1] - xDomain[0];
    const ySpan = yDomain[1] - yDomain[0];

    const processedPath = buildPolylinePath(xScaled, yValues, xScale, yScale);
    const rawPath = showBackgroundRaw
      ? buildPolylinePath(rawXScaled, rawYValues, xScale, yScale)
      : '';

    const fitMinDisplay = result.elasticFit.range[0] * factor;
    const fitMaxDisplay = result.elasticFit.range[1] * factor;
    const fitX1 = xScale(fitMinDisplay);
    const fitX2 = xScale(fitMaxDisplay);

    const fitLineY1 =
      result.elasticFit.slope * result.elasticFit.range[0] +
      result.elasticFit.intercept;
    const fitLineY2 =
      result.elasticFit.slope * result.elasticFit.range[1] +
      result.elasticFit.intercept;

    const offsetStartDisplay = result.offsetLine.startX * factor;
    const offsetEndDisplay = result.offsetLine.endX * factor;
    const offsetStartY =
      result.offsetLine.slope * result.offsetLine.startX +
      result.offsetLine.intercept;
    const offsetEndY =
      result.offsetLine.slope * result.offsetLine.endX +
      result.offsetLine.intercept;

    const yieldCx =
      result.yieldStrain !== null ? xScale(result.yieldStrain * factor) : null;
    const yieldCy =
      result.yieldStrengthMPa !== null ? yScale(result.yieldStrengthMPa) : null;
    const utsCx = xScale(result.uniformStrain * factor);
    const utsCy = yScale(result.utsMPa);

    const lastIdx = xScaled.length - 1;
    const fractureCx = lastIdx >= 0 ? xScale(xScaled[lastIdx]) : null;
    const fractureCy = lastIdx >= 0 ? yScale(yValues[lastIdx]) : null;

    const pointRadius =
      xScaled.length > 300 ? 1.3 : xScaled.length > 120 ? 1.8 : 2.4;

    const clientXToLocalSvgX = (clientX: number): number => {
      const rect = overlayRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return margin.left;
      const svgX = ((clientX - rect.left) / rect.width) * innerWidth + margin.left;
      return Math.max(margin.left, Math.min(margin.left + innerWidth, svgX));
    };

    const handlePointerDown = (e: React.PointerEvent<SVGRectElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const svgX = clientXToLocalSvgX(e.clientX);
      setDragState({ startSvgX: svgX, currentSvgX: svgX });
    };

    const handlePointerMove = (e: React.PointerEvent<SVGRectElement>) => {
      if (!dragState) return;
      const svgX = clientXToLocalSvgX(e.clientX);
      setDragState({ ...dragState, currentSvgX: svgX });
    };

    const finishBrush = (e: React.PointerEvent<SVGRectElement>) => {
      if (!dragState) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const x1Px = Math.min(dragState.startSvgX, dragState.currentSvgX);
      const x2Px = Math.max(dragState.startSvgX, dragState.currentSvgX);
      setDragState(null);

      if (x2Px - x1Px < 6) {
        return;
      }

      const d1 = xScale.invert(x1Px) / factor;
      const d2 = xScale.invert(x2Px) / factor;
      onElasticRangeBrush([Math.min(d1, d2), Math.max(d1, d2)]);
    };

    const offsetSubscript = formatOffsetSubscript(params.yieldOffset);

    const defaultCurveLabel = params.smoothing.enabled
      ? 'Curva suavizada (SG)'
      : 'Curva experimental';
    const mainCurveLabel =
      legendLabel && legendLabel.trim().length > 0
        ? legendLabel.trim()
        : defaultCurveLabel;

    const legendItems: { label: string; color: string; dashed?: boolean }[] = [
      { label: mainCurveLabel, color: '#0f172a' },
      ...(showBackgroundRaw
        ? [{ label: 'Curva bruta', color: '#94a3b8' }]
        : []),
      { label: 'Ajuste elástico (E)', color: '#2563eb' },
      ...(displayOptions.showOffsetLine
        ? [
            {
              label: `Reta offset ${offsetSubscript}%`,
              color: '#dc2626',
              dashed: true,
            },
          ]
        : []),
    ];

    const maxLegendChars = Math.max(...legendItems.map((i) => i.label.length), 14);
    const legendRowHeight = Math.round(16 * fontScale + 2);
    const legendWidth = Math.min(
      innerWidth - 20,
      Math.max(158, Math.round(46 + maxLegendChars * legendFontSize * 0.58)),
    );
    const legendHeight = 12 + legendItems.length * legendRowHeight;

    // Evita colisão entre legenda e o inset no canto inferior direito
    const legendAtTopLeft =
      displayOptions.showElasticInset &&
      displayOptions.insetPosition === 'bottom-right';
    const legendX = legendAtTopLeft
      ? margin.left + 10
      : margin.left + innerWidth - legendWidth - 10;
    const legendY = legendAtTopLeft
      ? margin.top + 10
      : margin.top + innerHeight - legendHeight - 10;

    // Configuração do Inset (Zoom da região elástica)
    const insetBoxW = Math.round(innerWidth * 0.37);
    const insetBoxH = Math.round(innerHeight * 0.41);
    const insetPad = {
      top: Math.round(18 + 3 * fontScale),
      right: 12,
      bottom: Math.round(20 + 4 * fontScale),
      left: Math.round(36 + 6 * fontScale),
    };
    const insetPlotW = insetBoxW - insetPad.left - insetPad.right;
    const insetPlotH = insetBoxH - insetPad.top - insetPad.bottom;

    const insetBoxX =
      displayOptions.insetPosition === 'top-left'
        ? margin.left + 12
        : margin.left + innerWidth - insetBoxW - 12;
    const insetBoxY =
      displayOptions.insetPosition === 'bottom-right'
        ? margin.top + innerHeight - insetBoxH - 12
        : margin.top + 12;

    const insetInnerX = insetBoxX + insetPad.left;
    const insetInnerY = insetBoxY + insetPad.top;

    const maxProcessedXMmMm =
      result.processedSeries.x[result.processedSeries.x.length - 1] ?? 0.01;
    const rawInsetEndMmMm = Math.max(
      result.elasticFit.range[1] * 2.5,
      (result.yieldStrain ?? result.elasticFit.range[1]) * 1.4,
    );
    const insetStartMmMm = Math.min(0, result.elasticFit.range[0]);
    let insetEndMmMm = Math.min(maxProcessedXMmMm, rawInsetEndMmMm);
    if (insetEndMmMm <= insetStartMmMm) {
      insetEndMmMm = Math.max(result.elasticFit.range[1] * 1.5, insetStartMmMm + 0.001);
    }

    const insetXMinDisplay = insetStartMmMm * factor;
    const insetXMaxDisplay = insetEndMmMm * factor;

    let insetMaxY = 0;
    for (let i = 0; i < result.processedSeries.x.length; i += 1) {
      if (result.processedSeries.x[i] <= insetEndMmMm * 1.05) {
        if (yValues[i] > insetMaxY) insetMaxY = yValues[i];
      }
    }
    if (
      result.yieldStrengthMPa !== null &&
      result.yieldStrain !== null &&
      result.yieldStrain <= insetEndMmMm * 1.05
    ) {
      insetMaxY = Math.max(insetMaxY, result.yieldStrengthMPa);
    }
    if (insetMaxY <= 0) insetMaxY = yMax * 0.4;

    const insetXScale = scaleLinear()
      .domain([insetXMinDisplay, insetXMaxDisplay])
      .range([insetInnerX, insetInnerX + insetPlotW]);
    const insetYScale = scaleLinear()
      .domain([0, insetMaxY * 1.14])
      .range([insetInnerY + insetPlotH, insetInnerY]);

    const insetXTicks = insetXScale.ticks(3);
    const insetYTicks = insetYScale.ticks(3);
    const insetXSpan = insetXMaxDisplay - insetXMinDisplay;
    const insetYSpan = insetMaxY * 1.14;
    const insetTickFont = 8.5 * fontScale;
    const insetCurvePath = buildPolylinePath(
      xScaled,
      yValues,
      insetXScale,
      insetYScale,
    );
    const insetFitX1 = insetXScale(fitMinDisplay);
    const insetFitX2 = insetXScale(fitMaxDisplay);
    const insetYieldCx =
      result.yieldStrain !== null
        ? insetXScale(result.yieldStrain * factor)
        : null;
    const insetYieldCy =
      result.yieldStrengthMPa !== null
        ? insetYScale(result.yieldStrengthMPa)
        : null;

    const fractureLabelOnLeft =
      fractureCx !== null && fractureCx > margin.left + innerWidth - 62;
    const fractureLabelBelow =
      fractureCy !== null && fractureCy < margin.top + 22;

    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${SVG_WIDTH} ${svgHeight}`}
        role="img"
        aria-label="Gráfico Tensão versus Deformação de Engenharia"
        style={{
          width: '100%',
          height: 'auto',
          display: 'block',
          backgroundColor: '#ffffff',
          fontFamily: FONT_FAMILY,
          fontVariantNumeric: 'tabular-nums',
          userSelect: 'none',
        }}
      >
        <defs>
          <clipPath id={clipId}>
            <rect
              x={margin.left}
              y={margin.top}
              width={innerWidth}
              height={innerHeight}
            />
          </clipPath>
          <clipPath id={insetClipId}>
            <rect
              x={insetInnerX}
              y={insetInnerY}
              width={insetPlotW}
              height={insetPlotH}
            />
          </clipPath>
        </defs>

        {/* Fundo branco explícito para exportação limpa */}
        <rect
          data-export-bg="true"
          x={0}
          y={0}
          width={SVG_WIDTH}
          height={svgHeight}
          fill="#ffffff"
        />

        {/* Título discreto da amostra ou título de publicação */}
        {resolvedTitle.length > 0 && (
          <text
            x={margin.left}
            y={Math.round(11 + 6 * fontScale)}
            fill="#1e293b"
            fontSize={titleFontSize}
            fontWeight={600}
            style={{ fontFamily: FONT_FAMILY }}
          >
            {resolvedTitle}
          </text>
        )}

        {/* Grade sutil */}
        {displayOptions.showGrid && (
          <g clipPath={`url(#${clipId})`}>
            {xTicks.map((tick) => {
              const px = xScale(tick);
              return (
                <line
                  key={`gx-${tick}`}
                  x1={px}
                  y1={margin.top}
                  x2={px}
                  y2={margin.top + innerHeight}
                  stroke="#e2e8f0"
                  strokeWidth={0.75}
                />
              );
            })}
            {yTicks.map((tick) => {
              const py = yScale(tick);
              return (
                <line
                  key={`gy-${tick}`}
                  x1={margin.left}
                  y1={py}
                  x2={margin.left + innerWidth}
                  y2={py}
                  stroke="#e2e8f0"
                  strokeWidth={0.75}
                />
              );
            })}
          </g>
        )}

        {/* Camadas plotadas recortadas na caixa interna */}
        <g clipPath={`url(#${clipId})`}>
          {/* Faixa sombreada do trecho elástico */}
          <rect
            x={Math.min(fitX1, fitX2)}
            y={margin.top}
            width={Math.max(1.5, Math.abs(fitX2 - fitX1))}
            height={innerHeight}
            fill="#2563eb"
            fillOpacity={0.08}
          />
          <line
            x1={fitX1}
            y1={margin.top}
            x2={fitX1}
            y2={margin.top + innerHeight}
            stroke="#2563eb"
            strokeOpacity={0.35}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <line
            x1={fitX2}
            y1={margin.top}
            x2={fitX2}
            y2={margin.top + innerHeight}
            stroke="#2563eb"
            strokeOpacity={0.35}
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Curva bruta ao fundo */}
          {showBackgroundRaw && rawPath.length > 0 && (
            <path
              d={rawPath}
              fill="none"
              stroke="#94a3b8"
              strokeWidth={1.3}
              strokeOpacity={0.85}
            />
          )}

          {/* Pontos experimentais discretos sobre dados originais */}
          {displayOptions.showDataPoints &&
            xScaled.map((xv, idx) => {
              const yv = rawYValues[idx] ?? yValues[idx];
              const cx = xScale(xv);
              const cy = yScale(yv);
              if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
              return (
                <circle
                  key={`pt-${idx}`}
                  cx={cx}
                  cy={cy}
                  r={pointRadius}
                  fill="#475569"
                  fillOpacity={0.65}
                />
              );
            })}

          {/* Curva processada principal */}
          {processedPath.length > 0 && (
            <path
              d={processedPath}
              fill="none"
              stroke="#0f172a"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Reta de ajuste elástico */}
          <line
            x1={xScale(fitMinDisplay)}
            y1={yScale(fitLineY1)}
            x2={xScale(fitMaxDisplay)}
            y2={yScale(fitLineY2)}
            stroke="#2563eb"
            strokeWidth={2.4}
          />

          {/* Reta auxiliar tracejada do offset */}
          {displayOptions.showOffsetLine && (
            <line
              x1={xScale(offsetStartDisplay)}
              y1={yScale(offsetStartY)}
              x2={xScale(offsetEndDisplay)}
              y2={yScale(offsetEndY)}
              stroke="#dc2626"
              strokeWidth={1.6}
              strokeDasharray="6 4"
            />
          )}

          {/* Marcador do ponto de escoamento com subscrito real */}
          {displayOptions.showOffsetLine && yieldCx !== null && yieldCy !== null && (
            <g>
              <circle
                cx={yieldCx}
                cy={yieldCy}
                r={4.2}
                fill="#dc2626"
                stroke="#ffffff"
                strokeWidth={1.5}
              />
              <text
                x={yieldCx + 7}
                y={yieldCy - 7}
                fill="#991b1b"
                fontSize={markerFontSize}
                fontWeight={600}
                style={{ fontFamily: FONT_FAMILY }}
              >
                σ
                <tspan
                  dy={Math.round(3 * fontScale)}
                  fontSize={markerFontSize * 0.76}
                >
                  {offsetSubscript}
                </tspan>
              </text>
            </g>
          )}

          {/* Marcador discreto no UTS */}
          {displayOptions.showUtsMarker && (
            <g>
              <circle
                cx={utsCx}
                cy={utsCy}
                r={4.2}
                fill="#0284c7"
                stroke="#ffffff"
                strokeWidth={1.5}
              />
              <text
                x={Math.min(utsCx + 7, margin.left + innerWidth - 40)}
                y={Math.max(utsCy - 8, margin.top + 16)}
                fill="#075985"
                fontSize={markerFontSize}
                fontWeight={600}
                style={{ fontFamily: FONT_FAMILY }}
              >
                UTS
              </text>
            </g>
          )}

          {/* Marcador discreto de fratura (×) */}
          {displayOptions.showFractureMarker &&
            fractureCx !== null &&
            fractureCy !== null && (
              <g>
                <line
                  x1={fractureCx - 4}
                  y1={fractureCy - 4}
                  x2={fractureCx + 4}
                  y2={fractureCy + 4}
                  stroke="#b45309"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                <line
                  x1={fractureCx - 4}
                  y1={fractureCy + 4}
                  x2={fractureCx + 4}
                  y2={fractureCy - 4}
                  stroke="#b45309"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                <text
                  x={fractureLabelOnLeft ? fractureCx - 7 : fractureCx + 7}
                  y={fractureLabelBelow ? fractureCy + 14 : fractureCy - 7}
                  textAnchor={fractureLabelOnLeft ? 'end' : 'start'}
                  fill="#92400e"
                  fontSize={markerFontSize}
                  fontWeight={600}
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  Fratura
                </text>
              </g>
            )}

          {/* Retângulo do brush ativo durante arraste (ignorado na exportação) */}
          {dragState && (
            <rect
              data-export-ignore="true"
              x={Math.min(dragState.startSvgX, dragState.currentSvgX)}
              y={margin.top}
              width={Math.abs(dragState.currentSvgX - dragState.startSvgX)}
              height={innerHeight}
              fill="#2563eb"
              fillOpacity={0.16}
              stroke="#2563eb"
              strokeWidth={1}
            />
          )}
        </g>

        {/* Zoom da região elástica (Inset) */}
        {displayOptions.showElasticInset && insetPlotW > 40 && insetPlotH > 40 && (
          <g>
            <rect
              x={insetBoxX}
              y={insetBoxY}
              width={insetBoxW}
              height={insetBoxH}
              rx={3}
              fill="#ffffff"
              fillOpacity={0.97}
              stroke="#475569"
              strokeWidth={1}
            />
            <text
              x={insetInnerX}
              y={insetBoxY + Math.round(12 + 2 * fontScale)}
              fill="#334155"
              fontSize={insetTickFont + 0.5}
              fontWeight={600}
              style={{ fontFamily: FONT_FAMILY }}
            >
              Zoom elástico
            </text>

            <g clipPath={`url(#${insetClipId})`}>
              <rect
                x={Math.min(insetFitX1, insetFitX2)}
                y={insetInnerY}
                width={Math.max(1.5, Math.abs(insetFitX2 - insetFitX1))}
                height={insetPlotH}
                fill="#2563eb"
                fillOpacity={0.09}
              />

              {displayOptions.showDataPoints &&
                xScaled.map((xv, idx) => {
                  if (result.processedSeries.x[idx] > insetEndMmMm * 1.1) {
                    return null;
                  }
                  const yv = rawYValues[idx] ?? yValues[idx];
                  const cx = insetXScale(xv);
                  const cy = insetYScale(yv);
                  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
                  return (
                    <circle
                      key={`ipt-${idx}`}
                      cx={cx}
                      cy={cy}
                      r={Math.max(1.2, pointRadius * 0.85)}
                      fill="#475569"
                      fillOpacity={0.65}
                    />
                  );
                })}

              {insetCurvePath.length > 0 && (
                <path
                  d={insetCurvePath}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth={1.6}
                  strokeLinejoin="round"
                />
              )}

              <line
                x1={insetXScale(fitMinDisplay)}
                y1={insetYScale(fitLineY1)}
                x2={insetXScale(fitMaxDisplay)}
                y2={insetYScale(fitLineY2)}
                stroke="#2563eb"
                strokeWidth={2}
              />

              {displayOptions.showOffsetLine && (
                <line
                  x1={insetXScale(offsetStartDisplay)}
                  y1={insetYScale(offsetStartY)}
                  x2={insetXScale(offsetEndDisplay)}
                  y2={insetYScale(offsetEndY)}
                  stroke="#dc2626"
                  strokeWidth={1.35}
                  strokeDasharray="4 3"
                />
              )}

              {displayOptions.showOffsetLine &&
                insetYieldCx !== null &&
                insetYieldCy !== null && (
                  <g>
                    <circle
                      cx={insetYieldCx}
                      cy={insetYieldCy}
                      r={3.3}
                      fill="#dc2626"
                      stroke="#ffffff"
                      strokeWidth={1.2}
                    />
                    <text
                      x={Math.min(insetYieldCx + 5, insetInnerX + insetPlotW - 22)}
                      y={Math.max(insetYieldCy - 5, insetInnerY + 11)}
                      fill="#991b1b"
                      fontSize={insetTickFont + 0.8}
                      fontWeight={600}
                      style={{ fontFamily: FONT_FAMILY }}
                    >
                      σ
                      <tspan dy={2.5} fontSize={(insetTickFont + 0.8) * 0.75}>
                        {offsetSubscript}
                      </tspan>
                    </text>
                  </g>
                )}
            </g>

            {/* Moldura e ticks do inset */}
            <rect
              x={insetInnerX}
              y={insetInnerY}
              width={insetPlotW}
              height={insetPlotH}
              fill="none"
              stroke="#0f172a"
              strokeWidth={0.9}
            />

            {insetXTicks.map((tick) => {
              const px = insetXScale(tick);
              return (
                <g key={`ixt-${tick}`}>
                  <line
                    x1={px}
                    y1={insetInnerY + insetPlotH}
                    x2={px}
                    y2={insetInnerY + insetPlotH - 3.5}
                    stroke="#0f172a"
                    strokeWidth={0.85}
                  />
                  <line
                    x1={px}
                    y1={insetInnerY}
                    x2={px}
                    y2={insetInnerY + 3.5}
                    stroke="#0f172a"
                    strokeWidth={0.85}
                  />
                  <text
                    x={px}
                    y={insetInnerY + insetPlotH + Math.round(10 * fontScale + 1)}
                    textAnchor="middle"
                    fill="#334155"
                    fontSize={insetTickFont}
                    style={{ fontFamily: FONT_FAMILY }}
                  >
                    {formatTickValue(tick, insetXSpan)}
                  </text>
                </g>
              );
            })}

            {insetYTicks.map((tick) => {
              const py = insetYScale(tick);
              return (
                <g key={`iyt-${tick}`}>
                  <line
                    x1={insetInnerX}
                    y1={py}
                    x2={insetInnerX + 3.5}
                    y2={py}
                    stroke="#0f172a"
                    strokeWidth={0.85}
                  />
                  <line
                    x1={insetInnerX + insetPlotW}
                    y1={py}
                    x2={insetInnerX + insetPlotW - 3.5}
                    y2={py}
                    stroke="#0f172a"
                    strokeWidth={0.85}
                  />
                  <text
                    x={insetInnerX - 5}
                    y={py + 3}
                    textAnchor="end"
                    fill="#334155"
                    fontSize={insetTickFont}
                    style={{ fontFamily: FONT_FAMILY }}
                  >
                    {formatTickValue(tick, insetYSpan)}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Legenda embutida */}
        <g>
          <rect
            x={legendX}
            y={legendY}
            width={legendWidth}
            height={legendHeight}
            rx={3}
            fill="#ffffff"
            fillOpacity={0.94}
            stroke="#cbd5e1"
            strokeWidth={0.8}
          />
          {legendItems.map((item, idx) => {
            const rowY =
              legendY + Math.round(legendRowHeight * 0.78) + idx * legendRowHeight;
            return (
              <g key={item.label}>
                <line
                  x1={legendX + 8}
                  y1={rowY - Math.round(3.5 * fontScale)}
                  x2={legendX + 26}
                  y2={rowY - Math.round(3.5 * fontScale)}
                  stroke={item.color}
                  strokeWidth={2}
                  strokeDasharray={item.dashed ? '4 3' : undefined}
                />
                <text
                  x={legendX + 32}
                  y={rowY}
                  fill="#1e293b"
                  fontSize={legendFontSize}
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  {item.label}
                </text>
              </g>
            );
          })}
        </g>

        {/* Moldura fechada de 4 lados */}
        <rect
          x={margin.left}
          y={margin.top}
          width={innerWidth}
          height={innerHeight}
          fill="none"
          stroke="#0f172a"
          strokeWidth={1.2}
        />

        {/* Ticks voltados para dentro (inferior, superior, esquerdo, direito) */}
        <g>
          {xTicks.map((tick) => {
            const px = xScale(tick);
            return (
              <g key={`xt-${tick}`}>
                <line
                  x1={px}
                  y1={margin.top + innerHeight}
                  x2={px}
                  y2={margin.top + innerHeight - TICK_LEN}
                  stroke="#0f172a"
                  strokeWidth={1}
                />
                <line
                  x1={px}
                  y1={margin.top}
                  x2={px}
                  y2={margin.top + TICK_LEN}
                  stroke="#0f172a"
                  strokeWidth={1}
                />
                <text
                  x={px}
                  y={margin.top + innerHeight + Math.round(14 * fontScale + 2)}
                  textAnchor="middle"
                  fill="#1e293b"
                  fontSize={tickFontSize}
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  {formatTickValue(tick, xSpan)}
                </text>
              </g>
            );
          })}

          {yTicks.map((tick) => {
            const py = yScale(tick);
            return (
              <g key={`yt-${tick}`}>
                <line
                  x1={margin.left}
                  y1={py}
                  x2={margin.left + TICK_LEN}
                  y2={py}
                  stroke="#0f172a"
                  strokeWidth={1}
                />
                <line
                  x1={margin.left + innerWidth}
                  y1={py}
                  x2={margin.left + innerWidth - TICK_LEN}
                  y2={py}
                  stroke="#0f172a"
                  strokeWidth={1}
                />
                <text
                  x={margin.left - 8}
                  y={py + Math.round(3.5 * fontScale)}
                  textAnchor="end"
                  fill="#1e293b"
                  fontSize={tickFontSize}
                  style={{ fontFamily: FONT_FAMILY }}
                >
                  {formatTickValue(tick, ySpan)}
                </text>
              </g>
            );
          })}
        </g>

        {/* Rótulos dos eixos */}
        <text
          x={margin.left + innerWidth / 2}
          y={svgHeight - Math.round(10 + 2 * fontScale)}
          textAnchor="middle"
          fill="#0f172a"
          fontSize={axisFontSize}
          fontWeight={600}
          style={{ fontFamily: FONT_FAMILY }}
        >
          Deformação de Engenharia ({displayOptions.strainUnit})
        </text>
        <text
          x={Math.round(14 + 4 * fontScale)}
          y={margin.top + innerHeight / 2}
          textAnchor="middle"
          fill="#0f172a"
          fontSize={axisFontSize}
          fontWeight={600}
          transform={`rotate(-90 ${Math.round(14 + 4 * fontScale)} ${margin.top + innerHeight / 2})`}
          style={{ fontFamily: FONT_FAMILY }}
        >
          Tensão de Engenharia (MPa)
        </text>

        {/* Camada transparente de captura do brush horizontal (ignorada na exportação) */}
        <rect
          ref={overlayRef}
          data-export-ignore="true"
          x={margin.left}
          y={margin.top}
          width={innerWidth}
          height={innerHeight}
          fill="transparent"
          style={{ cursor: 'crosshair' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishBrush}
          onPointerCancel={finishBrush}
        />
      </svg>
    );
  },
);
