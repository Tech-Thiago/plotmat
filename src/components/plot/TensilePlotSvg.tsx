import { scaleLinear } from 'd3-scale';
import { forwardRef, useId, useRef, useState } from 'react';
import { estimateLabelWidth, LabelPill } from '../../core/plot/index.ts';
import type { TensileParams, TensileResult } from '../../modules/tensile/index.ts';
import type { PlotDisplayOptions } from './PlotToolbar.tsx';
import {
  DEFAULT_PUBLICATION_PLOT_CONFIG,
  type CornerPosition,
  type PublicationPlotConfig,
} from './types.ts';

export interface PlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: TensileResult;
  isActive: boolean;
}

export interface TensilePlotSvgProps {
  result: TensileResult;
  params: TensileParams;
  displayOptions: PlotDisplayOptions;
  /** Configurações finas de publicação (limites de eixos, legenda, inset, traço e grade). */
  publicationPlotConfig?: PublicationPlotConfig;
  /** Lista opcional de curvas visíveis para modo sobreposto (múltiplas réplicas). */
  series?: readonly PlotSeriesEntry[];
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

function resolveCornerCoords(
  position: CornerPosition,
  boxW: number,
  boxH: number,
  innerWidth: number,
  innerHeight: number,
  pad = 12,
): { x: number; y: number } {
  const isRight = position === 'bottom-right' || position === 'top-right';
  const isBottom = position === 'bottom-right' || position === 'bottom-left';
  return {
    x: isRight ? innerWidth - boxW - pad : pad,
    y: isBottom ? innerHeight - boxH - pad : pad,
  };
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
      publicationPlotConfig = DEFAULT_PUBLICATION_PLOT_CONFIG,
      series,
      onElasticRangeBrush,
      title,
      legendLabel,
      fontSizePt = 10,
      widthMm,
      heightMm,
    },
    ref,
  ) {
    const plotClipId = useId();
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

    const defaultCurveLabel = params.smoothing.enabled
      ? 'Curva suavizada (SG)'
      : 'Curva experimental';
    const mainCurveLabel =
      legendLabel && legendLabel.trim().length > 0
        ? legendLabel.trim()
        : defaultCurveLabel;

    const effectiveSeries: readonly PlotSeriesEntry[] =
      series && series.length > 0
        ? series
        : [
            {
              id: 'active',
              name: mainCurveLabel,
              color: '#0f172a',
              result,
              isActive: true,
            },
          ];

    const isMultiCurve = effectiveSeries.length >= 2;
    const activeIsVisible =
      !series || series.length === 0 || effectiveSeries.some((s) => s.isActive);

    const resolvedTitle =
      title !== undefined
        ? title.trim()
        : isMultiCurve
          ? 'Ensaio de Tração — Comparativo'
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
      !isMultiCurve &&
      activeIsVisible &&
      displayOptions.showRawCurve &&
      (params.smoothing.enabled ||
        params.toeCorrection ||
        Boolean(params.zeroInitialLoad) ||
        (params.machineStiffnessKnPerMm ?? 0) > 0);

    const showTrueCurve =
      displayOptions.showTrueCurve &&
      effectiveSeries.some((s) => s.result.trueSeries.x.length > 0);
    const showHollomonOverlay =
      showTrueCurve &&
      activeIsVisible &&
      displayOptions.showHollomonFit &&
      result.hollomonFit !== null;

    const scaledEntries = effectiveSeries.map((entry) => ({
      ...entry,
      xScaled: entry.result.processedSeries.x.map((v) => v * factor),
      yValues: entry.result.processedSeries.y,
      trueXScaled: showTrueCurve
        ? entry.result.trueSeries.x.map((v) => v * factor)
        : [],
      trueYValues: showTrueCurve ? entry.result.trueSeries.y : [],
    }));

    const hollomonXScaled =
      showHollomonOverlay && result.hollomonFit
        ? result.hollomonFit.predictedTrueCurve.x.map((v) => v * factor)
        : [];
    const hollomonYValues =
      showHollomonOverlay && result.hollomonFit
        ? result.hollomonFit.predictedTrueCurve.y
        : [];

    const allX: number[] = [];
    const allY: number[] = [];
    for (const entry of scaledEntries) {
      allX.push(...entry.xScaled);
      allY.push(...entry.yValues);
      if (showTrueCurve) {
        allX.push(...entry.trueXScaled);
        allY.push(...entry.trueYValues);
      }
    }
    if (showBackgroundRaw) {
      allX.push(...rawXScaled);
      allY.push(...rawYValues);
    }
    if (showHollomonOverlay) {
      allX.push(...hollomonXScaled);
      allY.push(...hollomonYValues);
    }

    const xMin = Math.min(...allX, 0);
    let xMax = Math.max(...allX);
    const yMin = Math.min(...allY, 0);
    let yMax = Math.max(...allY);

    if (xMax <= xMin) xMax = xMin + 1;
    if (yMax <= yMin) yMax = yMin + 1;

    const xPadLeft = (xMax - xMin) * 0.04;
    const xPadRight = (xMax - xMin) * 0.07;
    const yPadTop = (yMax - yMin) * 0.09;
    const yPadBottom = yMin < 0 ? (yMax - yMin) * 0.04 : 0;

    const autoXMin = xMin - (xMin < 0 ? xPadLeft * 0.5 : 0);
    const autoXMax =
      xMax > 0 ? Math.max(xMax * 1.07, xMax + xPadRight) : xMax + xPadRight;
    const autoYMin = yMin - yPadBottom;
    const autoYMax = yMax + yPadTop;

    const { axisLimits, legendPosition, insetPosition, lineWidth, showGrid } =
      publicationPlotConfig;

    const candidateXMin = axisLimits.xMin ?? autoXMin;
    const candidateXMax = axisLimits.xMax ?? autoXMax;
    const finalXDomain: [number, number] =
      Number.isFinite(candidateXMin) &&
      Number.isFinite(candidateXMax) &&
      candidateXMin < candidateXMax
        ? [candidateXMin, candidateXMax]
        : [autoXMin, autoXMax];

    const candidateYMin = axisLimits.yMin ?? autoYMin;
    const candidateYMax = axisLimits.yMax ?? autoYMax;
    const finalYDomain: [number, number] =
      Number.isFinite(candidateYMin) &&
      Number.isFinite(candidateYMax) &&
      candidateYMin < candidateYMax
        ? [candidateYMin, candidateYMax]
        : [autoYMin, autoYMax];

    const xScale = scaleLinear()
      .domain(finalXDomain)
      .range([margin.left, margin.left + innerWidth]);

    const yScale = scaleLinear()
      .domain(finalYDomain)
      .range([margin.top + innerHeight, margin.top]);

    const plotXScale = scaleLinear()
      .domain(finalXDomain)
      .range([0, innerWidth]);

    const plotYScale = scaleLinear()
      .domain(finalYDomain)
      .range([innerHeight, 0]);

    const xTicks = xScale.ticks(7);
    const yTicks = yScale.ticks(6);
    const xDomain = xScale.domain();
    const yDomain = yScale.domain();
    const xSpan = xDomain[1] - xDomain[0];
    const ySpan = yDomain[1] - yDomain[0];

    const primaryStrokeWidth = lineWidth;
    const nonActiveStrokeWidth = Math.max(1.25, lineWidth * 0.85);
    const secondaryStrokeWidth = Math.max(1.25, lineWidth * 0.8);
    const hollomonStrokeWidth = Math.max(1.5, lineWidth * 0.95);
    const elasticFitStrokeWidth = Math.max(1.6, lineWidth * 1.05);

    const rawPath = showBackgroundRaw
      ? buildPolylinePath(rawXScaled, rawYValues, plotXScale, plotYScale)
      : '';
    const hollomonPath = showHollomonOverlay
      ? buildPolylinePath(hollomonXScaled, hollomonYValues, plotXScale, plotYScale)
      : '';

    const renderedEntries = [
      ...scaledEntries.filter((e) => !e.isActive),
      ...scaledEntries.filter((e) => e.isActive),
    ].map((entry) => ({
      ...entry,
      curvePath: buildPolylinePath(entry.xScaled, entry.yValues, plotXScale, plotYScale),
      truePath: showTrueCurve
        ? buildPolylinePath(entry.trueXScaled, entry.trueYValues, plotXScale, plotYScale)
        : '',
    }));

    const fitMinDisplay = result.modulusLine.x1 * factor;
    const fitMaxDisplay = result.modulusLine.x2 * factor;
    const fitX1 = plotXScale(fitMinDisplay);
    const fitX2 = plotXScale(fitMaxDisplay);

    const fitLineY1 = result.modulusLine.y1;
    const fitLineY2 = result.modulusLine.y2;

    const isOffsetYield = result.yieldMode === 'offset';
    const isLudersYield = result.yieldMode === 'luders';

    const offsetStartDisplay = result.offsetLine.startX * factor;
    const offsetEndDisplay = result.offsetLine.endX * factor;
    const offsetStartY =
      result.offsetLine.slope * result.offsetLine.startX +
      result.offsetLine.intercept;
    const offsetEndY =
      result.offsetLine.slope * result.offsetLine.endX +
      result.offsetLine.intercept;

    const yieldCx =
      result.yieldStrain !== null ? plotXScale(result.yieldStrain * factor) : null;
    const yieldCy =
      result.yieldStrengthMPa !== null ? plotYScale(result.yieldStrengthMPa) : null;
    const upperYieldCx =
      isLudersYield && result.upperYieldStrain !== null
        ? plotXScale(result.upperYieldStrain * factor)
        : null;
    const upperYieldCy =
      isLudersYield && result.upperYieldMpa !== null
        ? plotYScale(result.upperYieldMpa)
        : null;
    const utsCx = plotXScale(result.uniformStrain * factor);
    const utsCy = plotYScale(result.utsMPa);

    const lastIdx = xScaled.length - 1;
    const fractureCx = lastIdx >= 0 ? plotXScale(xScaled[lastIdx]) : null;
    const fractureCy = lastIdx >= 0 ? plotYScale(yValues[lastIdx]) : null;

    const trueUtsCx = showTrueCurve
      ? plotXScale(result.trueUniformStrain * factor)
      : null;
    const trueUtsCy = showTrueCurve ? plotYScale(result.trueUtsMPa) : null;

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

    interface LegendEntry {
      key: string;
      label: string;
      color: string;
      kind: 'line' | 'dot' | 'cross';
      dashArray?: string;
      yieldSubscript?: string;
    }

    const isModulusFallback =
      result.modulusMode !== 'linear' &&
      result.warnings.some((w) => w.code === 'MODULUS_RANGE_OUT_OF_BOUNDS');

    const elasticLegendLabel = isModulusFallback
      ? 'Regressão linear (fallback)'
      : result.modulusMode === 'chord'
        ? 'Módulo cordal (ISO 527)'
        : result.modulusMode === 'secant'
          ? 'Módulo secante (ASTM D638)'
          : 'Ajuste elástico (E)';

    const markerLegendItems: LegendEntry[] = activeIsVisible
      ? [
          ...(displayOptions.showOffsetLine && isLudersYield
            ? [
                ...(upperYieldCx !== null && upperYieldCy !== null
                  ? [
                      {
                        key: 'marker-yield-upper',
                        label: 'Escoamento sup. (ReH)',
                        color: '#dc2626',
                        kind: 'dot' as const,
                      },
                    ]
                  : []),
                ...(yieldCx !== null && yieldCy !== null
                  ? [
                      {
                        key: 'marker-yield-lower',
                        label: 'Escoamento inf. (ReL)',
                        color: '#ea580c',
                        kind: 'dot' as const,
                      },
                    ]
                  : []),
              ]
            : displayOptions.showOffsetLine &&
                yieldCx !== null &&
                yieldCy !== null
              ? [
                  {
                    key: 'marker-yield',
                    label:
                      result.yieldMode === 'zero_slope'
                        ? 'Escoamento (dσ/dε = 0)'
                        : `Escoamento (\u03C3${offsetSubscript})`,
                    color: '#dc2626',
                    kind: 'dot' as const,
                    ...(isOffsetYield ? { yieldSubscript: offsetSubscript } : {}),
                  },
                ]
              : []),
          ...(displayOptions.showUtsMarker
            ? [
                {
                  key: 'marker-uts',
                  label: 'Resistência máxima (UTS)',
                  color: '#0284c7',
                  kind: 'dot' as const,
                },
              ]
            : []),
          ...(displayOptions.showFractureMarker &&
          fractureCx !== null &&
          fractureCy !== null
            ? [
                {
                  key: 'marker-fracture',
                  label: 'Fratura',
                  color: '#b45309',
                  kind: 'cross' as const,
                },
              ]
            : []),
        ]
      : [];

    const legendItems: LegendEntry[] = [
      ...(isMultiCurve
        ? [
            ...effectiveSeries.map((entry) => ({
              key: `series-${entry.id}`,
              label: entry.name,
              color: entry.color,
              kind: 'line' as const,
            })),
            ...(showTrueCurve
              ? [
                  {
                    key: 'true-curves',
                    label: 'Curvas verdadeiras (até UTS)',
                    color: '#475569',
                    kind: 'line' as const,
                    dashArray: '7 3',
                  },
                ]
              : []),
            ...(showHollomonOverlay && result.hollomonFit
              ? [
                  {
                    key: 'hollomon-active',
                    label: `Hollomon ativo (n = ${result.hollomonFit.n.toFixed(3).replace('.', ',')})`,
                    color: '#7c3aed',
                    kind: 'line' as const,
                  },
                ]
              : []),
          ]
        : [
            {
              key: 'main-curve',
              label:
                legendLabel && legendLabel.trim().length > 0
                  ? legendLabel.trim()
                  : series && series.length > 0
                    ? effectiveSeries[0].name
                    : mainCurveLabel,
              color: effectiveSeries[0].color,
              kind: 'line' as const,
            },
            ...(showBackgroundRaw
              ? [
                  {
                    key: 'raw-curve',
                    label: 'Curva bruta',
                    color: '#94a3b8',
                    kind: 'line' as const,
                  },
                ]
              : []),
            {
              key: 'elastic-fit',
              label: elasticLegendLabel,
              color: '#2563eb',
              kind: 'line' as const,
            },
            ...(displayOptions.showOffsetLine && isOffsetYield
              ? [
                  {
                    key: 'offset-line',
                    label: `Reta offset ${offsetSubscript}%`,
                    color: '#dc2626',
                    kind: 'line' as const,
                    dashArray: '4 3',
                  },
                ]
              : []),
            ...(showTrueCurve
              ? [
                  {
                    key: 'true-curve',
                    label: 'Curva verdadeira (até UTS)',
                    color: '#0f766e',
                    kind: 'line' as const,
                    dashArray: '7 3',
                  },
                ]
              : []),
            ...(showHollomonOverlay && result.hollomonFit
              ? [
                  {
                    key: 'hollomon-fit',
                    label: `Hollomon (n = ${result.hollomonFit.n.toFixed(3).replace('.', ',')})`,
                    color: '#7c3aed',
                    kind: 'line' as const,
                  },
                ]
              : []),
          ]),
      ...markerLegendItems,
    ];

    const maxLegendChars = Math.max(...legendItems.map((i) => i.label.length), 14);
    const legendRowHeight = Math.round(16 * fontScale + 2);
    const legendWidth = Math.min(
      innerWidth - 20,
      Math.max(158, Math.round(46 + maxLegendChars * legendFontSize * 0.58)),
    );
    const legendHeight = 12 + legendItems.length * legendRowHeight;

    const overlayPad = 12;
    const legendRelCoords =
      legendPosition !== 'hidden'
        ? resolveCornerCoords(
            legendPosition,
            legendWidth,
            legendHeight,
            innerWidth,
            innerHeight,
            overlayPad,
          )
        : null;
    const legendX = legendRelCoords ? margin.left + legendRelCoords.x : 0;
    const legendY = legendRelCoords ? margin.top + legendRelCoords.y : 0;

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

    const insetBaseRel = resolveCornerCoords(
      insetPosition,
      insetBoxW,
      insetBoxH,
      innerWidth,
      innerHeight,
      overlayPad,
    );
    let insetRelY = insetBaseRel.y;
    if (legendRelCoords && insetPosition === legendPosition) {
      if (insetPosition === 'bottom-right' || insetPosition === 'bottom-left') {
        insetRelY = legendRelCoords.y - insetBoxH - 10;
      } else {
        insetRelY = legendRelCoords.y + legendHeight + 10;
      }
      insetRelY = Math.max(
        overlayPad,
        Math.min(innerHeight - insetBoxH - overlayPad, insetRelY),
      );
    }

    const insetBoxX = margin.left + insetBaseRel.x;
    const insetBoxY = margin.top + insetRelY;

    const insetInnerX = insetBoxX + insetPad.left;
    const insetInnerY = insetBoxY + insetPad.top;

    const maxProcessedXMmMm =
      result.processedSeries.x[result.processedSeries.x.length - 1] ?? 0.01;
    const elasticRefEndMmMm = Math.max(
      result.elasticFit.range[1],
      result.modulusLine.x2,
    );
    const rawInsetEndMmMm = Math.max(
      elasticRefEndMmMm * 2.5,
      (result.yieldStrain ?? elasticRefEndMmMm) * 1.4,
      (result.upperYieldStrain ?? elasticRefEndMmMm) * 1.4,
    );
    const insetStartMmMm = Math.min(
      0,
      result.elasticFit.range[0],
      result.modulusLine.x1,
    );
    let insetEndMmMm = Math.min(maxProcessedXMmMm, rawInsetEndMmMm);
    if (insetEndMmMm <= insetStartMmMm) {
      insetEndMmMm = Math.max(elasticRefEndMmMm * 1.5, insetStartMmMm + 0.001);
    }

    const insetXMinDisplay = insetStartMmMm * factor;
    const insetXMaxDisplay = insetEndMmMm * factor;

    let insetMaxY = Math.max(result.modulusLine.y1, result.modulusLine.y2);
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
    if (
      isLudersYield &&
      result.upperYieldMpa !== null &&
      result.upperYieldStrain !== null &&
      result.upperYieldStrain <= insetEndMmMm * 1.05
    ) {
      insetMaxY = Math.max(insetMaxY, result.upperYieldMpa);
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
    const insetUpperYieldCx =
      isLudersYield && result.upperYieldStrain !== null
        ? insetXScale(result.upperYieldStrain * factor)
        : null;
    const insetUpperYieldCy =
      isLudersYield && result.upperYieldMpa !== null
        ? insetYScale(result.upperYieldMpa)
        : null;

    const trueUtsPillW = estimateLabelWidth('UTS verd.', markerFontSize) + 6;
    const trueUtsPillH = Math.ceil(markerFontSize * 1.45);
    const trueUtsLabelX =
      trueUtsCx !== null
        ? Math.max(4, Math.min(trueUtsCx + 7, innerWidth - trueUtsPillW - 4))
        : 0;
    const trueUtsLabelY =
      trueUtsCy !== null
        ? Math.max(4, Math.min(trueUtsCy - trueUtsPillH - 6, innerHeight - trueUtsPillH - 4))
        : 0;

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
          <clipPath id={plotClipId}>
            <rect x={0} y={0} width={innerWidth} height={innerHeight} />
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

        {/* Camadas internas da área de plotagem rigorosamente recortadas (compatível com svg2pdf.js) */}
        <g
          transform={`translate(${margin.left}, ${margin.top})`}
          clipPath={`url(#${plotClipId})`}
        >
          {/* Grade sutil */}
          {showGrid && (
            <g>
              {xTicks.map((tick) => {
                const px = plotXScale(tick);
                return (
                  <line
                    key={`gx-${tick}`}
                    x1={px}
                    y1={0}
                    x2={px}
                    y2={innerHeight}
                    stroke="#e2e8f0"
                    strokeWidth={0.75}
                  />
                );
              })}
              {yTicks.map((tick) => {
                const py = plotYScale(tick);
                return (
                  <line
                    key={`gy-${tick}`}
                    x1={0}
                    y1={py}
                    x2={innerWidth}
                    y2={py}
                    stroke="#e2e8f0"
                    strokeWidth={0.75}
                  />
                );
              })}
            </g>
          )}

          {/* Faixa sombreada do trecho elástico da amostra ativa */}
          {activeIsVisible && (
            <>
              <rect
                x={Math.min(fitX1, fitX2)}
                y={0}
                width={Math.max(1.5, Math.abs(fitX2 - fitX1))}
                height={innerHeight}
                fill="#2563eb"
                fillOpacity={0.08}
              />
              <line
                x1={fitX1}
                y1={0}
                x2={fitX1}
                y2={innerHeight}
                stroke="#2563eb"
                strokeOpacity={0.35}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <line
                x1={fitX2}
                y1={0}
                x2={fitX2}
                y2={innerHeight}
                stroke="#2563eb"
                strokeOpacity={0.35}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            </>
          )}

          {/* Curva bruta ao fundo (modo curva única) */}
          {showBackgroundRaw && rawPath.length > 0 && (
            <path
              d={rawPath}
              fill="none"
              stroke="#94a3b8"
              strokeWidth={Math.max(1.1, lineWidth * 0.65)}
              strokeOpacity={0.85}
            />
          )}

          {/* Pontos experimentais discretos */}
          {displayOptions.showDataPoints &&
            renderedEntries.map((entry) =>
              entry.xScaled.map((xv, idx) => {
                const yv =
                  !isMultiCurve && rawYValues[idx] !== undefined
                    ? rawYValues[idx]
                    : entry.yValues[idx];
                const cx = plotXScale(xv);
                const cy = plotYScale(yv);
                if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
                return (
                  <circle
                    key={`pt-${entry.id}-${idx}`}
                    cx={cx}
                    cy={cy}
                    r={pointRadius}
                    fill={isMultiCurve ? entry.color : '#475569'}
                    fillOpacity={isMultiCurve ? 0.55 : 0.65}
                  />
                );
              }),
            )}

          {/* Curvas processadas (não-ativas primeiro, ativa por cima) */}
          {renderedEntries.map((entry) =>
            entry.curvePath.length > 0 ? (
              <path
                key={`curve-${entry.id}`}
                d={entry.curvePath}
                fill="none"
                stroke={entry.color}
                strokeWidth={
                  isMultiCurve && !entry.isActive
                    ? nonActiveStrokeWidth
                    : primaryStrokeWidth
                }
                strokeOpacity={isMultiCurve && !entry.isActive ? 0.85 : 1}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null,
          )}

          {/* Curvas tensão-deformação verdadeiras até o início da estricção (UTS) */}
          {showTrueCurve &&
            renderedEntries.map((entry) =>
              entry.truePath.length > 0 ? (
                <path
                  key={`true-${entry.id}`}
                  d={entry.truePath}
                  fill="none"
                  stroke={isMultiCurve ? entry.color : '#0f766e'}
                  strokeWidth={secondaryStrokeWidth}
                  strokeOpacity={isMultiCurve && !entry.isActive ? 0.8 : 1}
                  strokeDasharray="8 4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null,
            )}

          {/* Curva predita de Hollomon sobre o trecho plástico uniforme (amostra ativa) */}
          {showHollomonOverlay && hollomonPath.length > 0 && (
            <path
              d={hollomonPath}
              fill="none"
              stroke="#7c3aed"
              strokeWidth={hollomonStrokeWidth}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Marcador discreto no ponto final da curva verdadeira da amostra ativa (UTS verd.) */}
          {showTrueCurve &&
            activeIsVisible &&
            trueUtsCx !== null &&
            trueUtsCy !== null && (
              <circle
                cx={trueUtsCx}
                cy={trueUtsCy}
                r={3.8}
                fill="#0f766e"
                stroke="#ffffff"
                strokeWidth={1.4}
              />
            )}

          {/* Reta de ajuste elástico (amostra ativa) */}
          {activeIsVisible && (
            <line
              x1={plotXScale(fitMinDisplay)}
              y1={plotYScale(fitLineY1)}
              x2={plotXScale(fitMaxDisplay)}
              y2={plotYScale(fitLineY2)}
              stroke="#2563eb"
              strokeWidth={elasticFitStrokeWidth}
            />
          )}

          {/* Reta auxiliar tracejada do offset (apenas no modo offset) */}
          {activeIsVisible && displayOptions.showOffsetLine && isOffsetYield && (
            <line
              x1={plotXScale(offsetStartDisplay)}
              y1={plotYScale(offsetStartY)}
              x2={plotXScale(offsetEndDisplay)}
              y2={plotYScale(offsetEndY)}
              stroke="#dc2626"
              strokeWidth={secondaryStrokeWidth}
              strokeDasharray="6 4"
            />
          )}

          {/* Marcador(es) de escoamento (amostra ativa) */}
          {activeIsVisible &&
            displayOptions.showOffsetLine &&
            isLudersYield &&
            upperYieldCx !== null &&
            upperYieldCy !== null && (
              <circle
                cx={upperYieldCx}
                cy={upperYieldCy}
                r={4.5}
                fill="#dc2626"
                stroke="#ffffff"
                strokeWidth={2}
              />
            )}
          {activeIsVisible &&
            displayOptions.showOffsetLine &&
            yieldCx !== null &&
            yieldCy !== null && (
              <circle
                cx={yieldCx}
                cy={yieldCy}
                r={4.5}
                fill={isLudersYield ? '#ea580c' : '#dc2626'}
                stroke="#ffffff"
                strokeWidth={2}
              />
            )}

          {/* Marcador discreto no UTS (amostra ativa) */}
          {activeIsVisible && displayOptions.showUtsMarker && (
            <circle
              cx={utsCx}
              cy={utsCy}
              r={4.5}
              fill="#0284c7"
              stroke="#ffffff"
              strokeWidth={2}
            />
          )}

          {/* Marcador discreto de fratura (×) da amostra ativa */}
          {activeIsVisible &&
            displayOptions.showFractureMarker &&
            fractureCx !== null &&
            fractureCy !== null && (
              <g>
                <line
                  x1={fractureCx - 4}
                  y1={fractureCy - 4}
                  x2={fractureCx + 4}
                  y2={fractureCy + 4}
                  stroke="#ffffff"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                />
                <line
                  x1={fractureCx - 4}
                  y1={fractureCy + 4}
                  x2={fractureCx + 4}
                  y2={fractureCy - 4}
                  stroke="#ffffff"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                />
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
              </g>
            )}

          {/* Retângulo do brush ativo durante arraste (ignorado na exportação) */}
          {dragState && (
            <rect
              data-export-ignore="true"
              x={Math.min(dragState.startSvgX, dragState.currentSvgX) - margin.left}
              y={0}
              width={Math.abs(dragState.currentSvgX - dragState.startSvgX)}
              height={innerHeight}
              fill="#2563eb"
              fillOpacity={0.16}
              stroke="#2563eb"
              strokeWidth={1}
            />
          )}
        </g>

        {/* Rótulo UTS verd. fora do clipPath com LabelPill (compatível com svg2pdf.js) */}
        {showTrueCurve &&
          activeIsVisible &&
          trueUtsCx !== null &&
          trueUtsCy !== null &&
          trueUtsCx >= 0 &&
          trueUtsCx <= innerWidth &&
          trueUtsCy >= 0 &&
          trueUtsCy <= innerHeight && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              <LabelPill
                x={trueUtsLabelX}
                y={trueUtsLabelY}
                width={trueUtsPillW}
                height={trueUtsPillH}
                fillOpacity={0.9}
              />
              <text
                x={trueUtsLabelX + trueUtsPillW / 2}
                y={trueUtsLabelY + trueUtsPillH * 0.5 + markerFontSize * 0.34}
                textAnchor="middle"
                fill="#115e59"
                fontSize={markerFontSize}
                fontWeight={600}
                style={{ fontFamily: FONT_FAMILY }}
              >
                UTS verd.
              </text>
            </g>
          )}

        {/* Zoom da região elástica (Inset) */}
        {activeIsVisible &&
          displayOptions.showElasticInset &&
          insetPlotW > 40 &&
          insetPlotH > 40 && (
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
                  stroke={
                    effectiveSeries.find((s) => s.isActive)?.color ?? '#0f172a'
                  }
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

              {displayOptions.showOffsetLine && isOffsetYield && (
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
                isLudersYield &&
                insetUpperYieldCx !== null &&
                insetUpperYieldCy !== null && (
                  <circle
                    cx={insetUpperYieldCx}
                    cy={insetUpperYieldCy}
                    r={3.5}
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth={1.6}
                  />
                )}

              {displayOptions.showOffsetLine &&
                insetYieldCx !== null &&
                insetYieldCy !== null && (
                  <circle
                    cx={insetYieldCx}
                    cy={insetYieldCy}
                    r={3.5}
                    fill={isLudersYield ? '#ea580c' : '#dc2626'}
                    stroke="#ffffff"
                    strokeWidth={1.6}
                  />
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
        {legendPosition !== 'hidden' && (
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
              const swatchY = rowY - Math.round(3.5 * fontScale);
              const swatchCenterX = legendX + 17;
              return (
                <g key={item.key}>
                  {item.kind === 'line' && (
                    <line
                      x1={legendX + 8}
                      y1={swatchY}
                      x2={legendX + 26}
                      y2={swatchY}
                      stroke={item.color}
                      strokeWidth={2}
                      strokeDasharray={item.dashArray}
                    />
                  )}
                  {item.kind === 'dot' && (
                    <circle
                      cx={swatchCenterX}
                      cy={swatchY}
                      r={3.8}
                      fill={item.color}
                      stroke="#ffffff"
                      strokeWidth={1.2}
                    />
                  )}
                  {item.kind === 'cross' && (
                    <g>
                      <line
                        x1={swatchCenterX - 3.5}
                        y1={swatchY - 3.5}
                        x2={swatchCenterX + 3.5}
                        y2={swatchY + 3.5}
                        stroke={item.color}
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                      <line
                        x1={swatchCenterX - 3.5}
                        y1={swatchY + 3.5}
                        x2={swatchCenterX + 3.5}
                        y2={swatchY - 3.5}
                        stroke={item.color}
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    </g>
                  )}
                  <text
                    x={legendX + 32}
                    y={rowY}
                    fill="#1e293b"
                    fontSize={legendFontSize}
                    style={{ fontFamily: FONT_FAMILY }}
                  >
                    {item.yieldSubscript !== undefined ? (
                      <>
                        {'Escoamento (\u03C3'}
                        <tspan
                          dy={2.5}
                          fontSize={legendFontSize * 0.78}
                        >
                          {item.yieldSubscript}
                        </tspan>
                        <tspan dy={-2.5}>)</tspan>
                      </>
                    ) : (
                      item.label
                    )}
                  </text>
                </g>
              );
            })}
          </g>
        )}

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
          {showTrueCurve
            ? `Deformação (${displayOptions.strainUnit})`
            : `Deformação de Engenharia (${displayOptions.strainUnit})`}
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
          {showTrueCurve ? 'Tensão (MPa)' : 'Tensão de Engenharia (MPa)'}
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
