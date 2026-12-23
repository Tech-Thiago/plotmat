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
  formatLogTickSci,
  LabelPill,
  placeFloatingBox,
  placeSmartLabels,
  SciText,
  type GridPoint,
  type SmartLabelInput,
} from '../../core/plot/index.ts';
import {
  getCie1931SpectralLocus,
  type LuminescenceResult,
} from '../../modules/luminescence/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface LuminescencePlotSeriesEntry {
  id: string;
  name: string;
  color: string;
  result: LuminescenceResult;
  isActive: boolean;
}

export interface LuminescencePlotDisplayOptions {
  showGrid: boolean;
  showPeakMarkers: boolean;
  showDeconvolution: boolean;
  showResiduals: boolean;
  showCieInset: boolean;
  quenchingView: 'stern_volmer' | 'double_log';
  lifetimeLogY: boolean;
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_LUMINESCENCE_PLOT_OPTIONS: LuminescencePlotDisplayOptions = {
  showGrid: true,
  showPeakMarkers: true,
  showDeconvolution: true,
  showResiduals: true,
  showCieInset: true,
  quenchingView: 'stern_volmer',
  lifetimeLogY: true,
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface LuminescencePlotSvgProps {
  series: readonly LuminescencePlotSeriesEntry[];
  options: LuminescencePlotDisplayOptions;
  onChangeOptions: (next: LuminescencePlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 440;
const RESIDUAL_HEIGHT = 128;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";
const DECONV_COLORS = [
  '#e11d48',
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0891b2',
];

function buildPath(
  xs: readonly number[],
  ys: readonly number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
): string {
  let d = '';
  let started = false;
  for (let i = 0; i < xs.length; i += 1) {
    const px = xScale(xs[i]);
    const py = yScale(ys[i]);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    d += !started
      ? `M${px.toFixed(2)},${py.toFixed(2)}`
      : `L${px.toFixed(2)},${py.toFixed(2)}`;
    started = true;
  }
  return d;
}

function fmtTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) > 0 && Math.abs(v) < 1e-3)) {
    return v.toExponential(1).replace('.', ',');
  }
  if (span < 0.2) return v.toFixed(3).replace('.', ',');
  if (span < 3) return v.toFixed(2).replace('.', ',');
  if (span < 30) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
}

const SUP_DIGITS: Record<string, string> = {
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
  '-': '⁻',
};

function formatSciPtBr(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(value)));
  const mantissa = value / Math.pow(10, exp);
  const mantStr = mantissa.toFixed(digits).replace('.', ',');
  const expStr = String(exp)
    .split('')
    .map((ch) => SUP_DIGITS[ch] ?? ch)
    .join('');
  return `${mantStr} × 10${expStr}`;
}

function truncateLegendLabel(name: string, maxChars = 24): string {
  return name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
}

/**
 * Gráfico SVG interativo padrão publicação para os 4 modos de Luminescência:
 * - `spectrum`: PL/PLE + deconvolução + resíduos + mini diagrama CIE 1931
 * - `quenching`: Stern–Volmer F₀/F vs [Q] + alternância para gráfico log–log
 * - `lifetime`: I(t) + ajuste exponencial + toggle Y logarítmico + resíduos
 * - `thermoluminescence`: curva glow I(T) + marcação T₁, T_m, T₂
 */
export const LuminescencePlotSvg = forwardRef<
  SVGSVGElement,
  LuminescencePlotSvgProps
>(function LuminescencePlotSvg(
  { series, options, onChangeOptions, activeSampleName },
  ref,
) {
  const internalSvgRef = useRef<SVGSVGElement>(null);
  useImperativeHandle(ref, () => internalSvgRef.current!, []);
  const clipId = useId();
  const resClipId = useId();
  const [dragStartX, setDragStartX] = useState<number | null>(null);
  const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);

  const activeEntry =
    series.find((s) => s.isActive) ?? series[0] ?? null;
  const activeResult = activeEntry?.result ?? null;
  const mode = activeResult?.mode ?? 'spectrum';

  const hasDeconvResiduals =
    mode === 'spectrum' &&
    options.showDeconvolution &&
    options.showResiduals &&
    Boolean(activeResult?.spectrum?.deconvolution);
  const hasLifetimeResiduals =
    mode === 'lifetime' &&
    options.showResiduals &&
    Boolean(activeResult?.lifetime);
  const showResidualsSubplot = hasDeconvResiduals || hasLifetimeResiduals;

  const totalHeight = showResidualsSubplot
    ? SVG_HEIGHT + RESIDUAL_HEIGHT
    : SVG_HEIGHT;

  const margin = {
    top: options.title.trim() ? 42 : 24,
    right: 26,
    bottom: 52,
    left: 68,
  };
  const plotLeft = margin.left;
  const plotRight = SVG_WIDTH - margin.right;
  const plotTop = margin.top;
  const plotBottom = SVG_HEIGHT - margin.bottom;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  // Domínios X e Y conforme o modo ativo
  const {
    xDomain,
    yDomain,
    xLabel,
    yLabel,
    useLogY,
  } = useMemo(() => {
    if (!activeResult) {
      return {
        xDomain: [0, 1] as [number, number],
        yDomain: [0, 1] as [number, number],
        xLabel: 'X',
        yLabel: 'Y',
        useLogY: false,
      };
    }

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    let xLbl = '';
    let yLbl = '';
    let logY = false;

    if (mode === 'spectrum') {
      xLbl = 'Comprimento de onda λ (nm)';
      yLbl =
        activeResult.resolvedParams.normalization === 'none'
          ? 'Intensidade (u.a.)'
          : 'Intensidade normalizada';
      const compatible = series.filter((s) => s.result.mode === 'spectrum' && s.result.spectrum);
      for (const s of compatible) {
        const sp = s.result.spectrum!;
        for (const x of sp.wavelengthNm) {
          if (x < xMin) xMin = x;
          if (x > xMax) xMax = x;
        }
        for (const y of sp.processedIntensity) {
          if (y < yMin) yMin = y;
          if (y > yMax) yMax = y;
        }
      }
      if (yMin > 0) yMin = 0;
    } else if (mode === 'quenching' && activeResult.quenching) {
      const q = activeResult.quenching;
      if (options.quenchingView === 'double_log' && q.doubleLogFit) {
        xLbl = `log₁₀([Q] / ${q.concentrationUnit})`;
        yLbl = 'log₁₀[(F₀ − F) / F]';
        for (const x of q.doubleLogFit.logQ) {
          if (x < xMin) xMin = x;
          if (x > xMax) xMax = x;
        }
        for (const y of q.doubleLogFit.logRatio) {
          if (y < yMin) yMin = y;
          if (y > yMax) yMax = y;
        }
      } else {
        xLbl = `Concentração do supressor [Q] (${q.concentrationUnit})`;
        yLbl = 'Razão F₀ / F';
        for (const pt of q.points) {
          if (pt.concentration < xMin) xMin = pt.concentration;
          if (pt.concentration > xMax) xMax = pt.concentration;
          const hiY = Math.max(pt.f0OverF, pt.predictedF0OverF);
          const loY = Math.min(pt.f0OverF, pt.predictedF0OverF);
          if (loY < yMin) yMin = loY;
          if (hiY > yMax) yMax = hiY;
        }
        yMin = Math.min(yMin, 0.9);
      }
    } else if (mode === 'lifetime' && activeResult.lifetime) {
      const lt = activeResult.lifetime;
      xLbl = `Tempo (${lt.timeUnit})`;
      yLbl = options.lifetimeLogY ? 'Intensidade I(t) [log]' : 'Intensidade I(t) (u.a.)';
      logY = options.lifetimeLogY;
      for (const t of lt.time) {
        if (t < xMin) xMin = t;
        if (t > xMax) xMax = t;
      }
      for (const y of lt.rawIntensity) {
        if (logY && y <= 0) continue;
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
      }
      if (!logY && yMin > 0) yMin = 0;
    } else if (mode === 'thermoluminescence' && activeResult.thermoluminescence) {
      const tl = activeResult.thermoluminescence;
      xLbl = `Temperatura (${tl.temperatureUnit === 'C' ? '°C' : 'K'})`;
      yLbl = 'Intensidade TL (u.a.)';
      for (const t of tl.temperatureDisplay) {
        if (t < xMin) xMin = t;
        if (t > xMax) xMax = t;
      }
      for (const y of tl.processedIntensity) {
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
      }
      if (yMin > 0) yMin = 0;
    }

    if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) {
      xMin = 0;
      xMax = 1;
    }
    if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMax <= yMin) {
      yMin = logY ? 0.1 : 0;
      yMax = logY ? 10 : 1;
    }

    const xPad = mode === 'quenching' ? (xMax - xMin) * 0.06 : 0;
    const yPad = logY ? 0 : (yMax - yMin) * 0.08;

    const finalXMin = options.axisLimits.xMin ?? xMin - xPad;
    const finalXMax = options.axisLimits.xMax ?? xMax + xPad;
    const finalYMin =
      options.axisLimits.yMin ?? (logY ? Math.max(1e-2, yMin * 0.8) : yMin);
    const finalYMax =
      options.axisLimits.yMax ?? (logY ? yMax * 1.4 : yMax + yPad);

    return {
      xDomain: [finalXMin, finalXMax] as [number, number],
      yDomain: [finalYMin, finalYMax] as [number, number],
      xLabel: xLbl,
      yLabel: yLbl,
      useLogY: logY,
    };
  }, [activeResult, mode, options.axisLimits, options.lifetimeLogY, options.quenchingView, series]);

  const xScale = useMemo(
    () => scaleLinear().domain(xDomain).range([plotLeft, plotRight]),
    [xDomain, plotLeft, plotRight],
  );
  const yScale = useMemo(
    () =>
      useLogY
        ? scaleLog().domain(yDomain).range([plotBottom, plotTop]).clamp(true)
        : scaleLinear().domain(yDomain).range([plotBottom, plotTop]),
    [useLogY, yDomain, plotBottom, plotTop],
  );

  const xTicks = useMemo(() => xScale.ticks(7), [xScale]);
  const { yGridTicks, yLabelTicks } = useMemo(() => {
    if (!useLogY) {
      const ticks = yScale.ticks(6);
      return { yGridTicks: ticks, yLabelTicks: ticks };
    }
    const yLo = Math.max(1e-12, yDomain[0]);
    const yHi = Math.max(yLo * 1.1, yDomain[1]);
    const minExp = Math.floor(Math.log10(yLo));
    const maxExp = Math.ceil(Math.log10(yHi));
    const decades = Math.log10(yHi / yLo);
    const labelMultipliers = decades > 2 ? [1] : [1, 2, 5];

    const grid: number[] = [];
    const labels: number[] = [];
    for (let exp = minExp; exp <= maxExp; exp += 1) {
      const base = Math.pow(10, exp);
      for (let m = 1; m <= 9; m += 1) {
        const val = m * base;
        if (val >= yLo * (1 - 1e-9) && val <= yHi * (1 + 1e-9)) {
          grid.push(val);
          if (labelMultipliers.includes(m)) {
            labels.push(val);
          }
        }
      }
    }
    return { yGridTicks: grid, yLabelTicks: labels };
  }, [useLogY, yDomain, yScale]);

  const cieLocus = useMemo(() => getCie1931SpectralLocus(8), []);

  // Brush horizontal zoom
  const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
    if (px >= plotLeft && px <= plotRight) {
      setDragStartX(px);
      setDragCurrentX(px);
    }
  };
  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (dragStartX === null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
    setDragCurrentX(Math.max(plotLeft, Math.min(plotRight, px)));
  };
  const handleMouseUp = () => {
    if (dragStartX !== null && dragCurrentX !== null && Math.abs(dragCurrentX - dragStartX) > 12) {
      const x1 = xScale.invert(Math.min(dragStartX, dragCurrentX));
      const x2 = xScale.invert(Math.max(dragStartX, dragCurrentX));
      onChangeOptions({
        ...options,
        axisLimits: { ...options.axisLimits, xMin: x1, xMax: x2 },
      });
    }
    setDragStartX(null);
    setDragCurrentX(null);
  };

  const hasCustomZoom =
    options.axisLimits.xMin !== null ||
    options.axisLimits.xMax !== null ||
    options.axisLimits.yMin !== null ||
    options.axisLimits.yMax !== null;

  const baseName = sanitizeFileNameBase(activeSampleName ?? 'luminescencia', 'luminescencia');

  // Subgráfico de resíduos (deconvolução ou lifetime)
  const residualData = useMemo(() => {
    if (hasDeconvResiduals && activeResult?.spectrum?.deconvolution) {
      const d = activeResult.spectrum.deconvolution;
      return { xs: d.wavelengthNm, rs: d.residuals };
    }
    if (hasLifetimeResiduals && activeResult?.lifetime) {
      const lt = activeResult.lifetime;
      return { xs: lt.fitTime, rs: lt.residuals };
    }
    return null;
  }, [activeResult, hasDeconvResiduals, hasLifetimeResiduals]);

  const resTop = SVG_HEIGHT + 10;
  const resBottom = totalHeight - 20;
  const resScaleY = useMemo(() => {
    if (!residualData || residualData.rs.length === 0) {
      return scaleLinear().domain([-1, 1]).range([resBottom, resTop]);
    }
    let maxAbs = 1e-6;
    for (const r of residualData.rs) {
      if (Math.abs(r) > maxAbs) maxAbs = Math.abs(r);
    }
    return scaleLinear()
      .domain([-maxAbs * 1.15, maxAbs * 1.15])
      .range([resBottom, resTop]);
  }, [residualData, resBottom, resTop]);

  const resYTicks = useMemo(() => resScaleY.ticks(3), [resScaleY]);

  // Motor compartilhado de ocupação 2D: curvas, CIE 1931, equação, legenda e rótulos sem colisões
  const plotLayout = useMemo(() => {
    const grid = createOccupancyGrid(plotWidth, plotHeight, 4);

    const toLocal = (xs: readonly number[], ys: readonly number[]): GridPoint[] => {
      const pts: GridPoint[] = [];
      for (let i = 0; i < xs.length; i += 1) {
        const yv = ys[i];
        if (!Number.isFinite(xs[i]) || !Number.isFinite(yv) || (useLogY && yv <= 0)) {
          pts.push({ x: Number.NaN, y: Number.NaN });
          continue;
        }
        pts.push({ x: xScale(xs[i]) - plotLeft, y: yScale(yv) - plotTop });
      }
      return pts;
    };

    // 1. Rasteriza todas as curvas e marcadores visíveis na grade
    const spectrumSeries = series.filter(
      (s) => s.result.mode === 'spectrum' && s.result.spectrum,
    );

    if (mode === 'spectrum') {
      for (const s of spectrumSeries) {
        const sp = s.result.spectrum!;
        grid.markPolyline(toLocal(sp.wavelengthNm, sp.processedIntensity), 100, 4);
      }
      if (options.showDeconvolution && activeResult?.spectrum?.deconvolution) {
        const dec = activeResult.spectrum.deconvolution;
        grid.markPolyline(toLocal(dec.wavelengthNm, dec.fittedEnvelope), 90, 3);
      }
    } else if (mode === 'quenching' && activeResult?.quenching) {
      const q = activeResult.quenching;
      if (options.quenchingView === 'double_log' && q.doubleLogFit) {
        const dl = q.doubleLogFit;
        grid.markPolyline(toLocal(dl.logQ, dl.predictedLogRatio), 100, 4);
        for (let i = 0; i < dl.logQ.length; i += 1) {
          grid.markPoint(
            xScale(dl.logQ[i]) - plotLeft,
            yScale(dl.logRatio[i]) - plotTop,
            6,
            140,
          );
        }
      } else {
        grid.markPolyline(
          toLocal(
            q.points.map((p) => p.concentration),
            q.points.map((p) => p.predictedF0OverF),
          ),
          100,
          4,
        );
        for (const pt of q.points) {
          grid.markPoint(
            xScale(pt.concentration) - plotLeft,
            yScale(pt.f0OverF) - plotTop,
            6,
            140,
          );
        }
      }
    } else if (mode === 'lifetime' && activeResult?.lifetime) {
      const lt = activeResult.lifetime;
      grid.markPolyline(toLocal(lt.time, lt.rawIntensity), 100, 4);
      grid.markPolyline(toLocal(lt.fitTime, lt.fitCurve), 100, 3);
    } else if (mode === 'thermoluminescence' && activeResult?.thermoluminescence) {
      const tl = activeResult.thermoluminescence;
      grid.markPolyline(toLocal(tl.temperatureDisplay, tl.processedIntensity), 100, 4);
      if (options.showPeakMarkers) {
        const toDisp = (k: number) =>
          tl.temperatureUnit === 'C' ? k - 273.15 : k;
        for (const pk of tl.peaks) {
          const x1 = xScale(toDisp(pk.t1K)) - plotLeft;
          const x2 = xScale(toDisp(pk.t2K)) - plotLeft;
          const xm = xScale(toDisp(pk.tmK)) - plotLeft;
          const ym = yScale(pk.intensity) - plotTop;
          const yHalf = yScale(pk.intensity * 0.5) - plotTop;
          grid.markPolyline(
            [
              { x: x1, y: yHalf },
              { x: x2, y: yHalf },
            ],
            80,
            2,
          );
          grid.markPoint(xm, ym, 5, 130);
        }
      }
    }

    // 2. Posiciona inset CIE 1931, legenda multi-curva e caixa de equação via placeFloatingBox
    const cie =
      mode === 'spectrum' && options.showCieInset
        ? (activeResult?.spectrum?.cie1931 ?? null)
        : null;

    const cieBox = cie
      ? placeFloatingBox(
          grid,
          { width: 116, height: 112 },
          { width: plotWidth, height: plotHeight },
          {
            preferredOrder: ['top-right', 'top-left', 'bottom-right', 'bottom-left'],
            margin: 10,
          },
        )
      : null;

    const legendItems =
      mode === 'spectrum' && spectrumSeries.length >= 2
        ? spectrumSeries.map((s) => ({
            ...s,
            shortName: truncateLegendLabel(s.name, 22),
          }))
        : [];

    const legendBox =
      legendItems.length >= 2
        ? placeFloatingBox(
            grid,
            {
              width: Math.min(
                220,
                Math.max(
                  118,
                  ...legendItems.map(
                    (it) => estimateLabelWidth(it.shortName, 10) + 34,
                  ),
                ),
              ),
              height: 12 + legendItems.length * 16,
            },
            { width: plotWidth, height: plotHeight },
            {
              preferredOrder: [
                'top-left',
                'top-right',
                'bottom-left',
                'bottom-right',
                'top-center',
                'bottom-center',
              ],
              margin: 10,
            },
          )
        : null;

    let eqLine1: string | null = null;
    let eqLine2: string | null = null;
    if (mode === 'quenching' && activeResult?.quenching) {
      const q = activeResult.quenching;
      if (options.quenchingView === 'double_log' && q.doubleLogFit) {
        eqLine1 = `log[(F_0−F)/F] = ${q.doubleLogFit.logKa.toFixed(2).replace('.', ',')} + ${q.doubleLogFit.bindingSitesN.toFixed(2).replace('.', ',')} log[Q]`;
        eqLine2 = `R² = ${q.doubleLogFit.r2.toFixed(4).replace('.', ',')}`;
      } else {
        eqLine1 = `F_0/F = ${q.intercept.toFixed(3).replace('.', ',')} + ${q.ksv.toFixed(4).replace('.', ',')} [Q]`;
        eqLine2 = `R² = ${q.r2.toFixed(4).replace('.', ',')}${
          q.kqMolarPerS !== null
            ? ` · k_q = ${formatSciPtBr(q.kqMolarPerS, 2)} M⁻¹s⁻¹`
            : ''
        }`;
      }
    }

    const eqBox =
      eqLine1 && eqLine2
        ? placeFloatingBox(
            grid,
            {
              width: Math.min(
                plotWidth - 20,
                Math.max(
                  estimateLabelWidth(eqLine1, 11) + 18,
                  estimateLabelWidth(eqLine2, 10) + 18,
                  220,
                ),
              ),
              height: 40,
            },
            { width: plotWidth, height: plotHeight },
            {
              preferredOrder: ['top-left', 'bottom-right', 'top-right', 'bottom-left'],
              margin: 10,
            },
          )
        : null;

    // 3. Posiciona todos os rótulos de picos (spectrum e TL) em uma única chamada a placeSmartLabels
    const labelInputs: SmartLabelInput[] = [];
    const peakAnchors: Array<{ id: string; x: number; y: number }> = [];

    if (mode === 'spectrum' && options.showPeakMarkers && activeResult?.spectrum) {
      const peaks = activeResult.spectrum.peaks.slice(0, 8);
      const maxInt = peaks.reduce((m, pk) => Math.max(m, pk.intensity), 1e-9);
      for (const pk of peaks) {
        const px = xScale(pk.wavelengthNm) - plotLeft;
        const py = yScale(pk.intensity) - plotTop;
        if (
          !Number.isFinite(px) ||
          !Number.isFinite(py) ||
          px < 4 ||
          px > plotWidth - 4 ||
          py < 4 ||
          py > plotHeight - 4
        ) {
          continue;
        }
        const id = `pk-${pk.index}`;
        peakAnchors.push({ id, x: px + plotLeft, y: py + plotTop });
        grid.markPoint(px, py, 4.5, 130);
        labelInputs.push({
          id,
          text: pk.wavelengthNm.toFixed(1).replace('.', ','),
          anchorX: px,
          anchorY: py,
          priority: 20 + (pk.intensity / maxInt) * 80,
          fontSize: 10,
          preferredSide: 'top',
          minOffsetPx: 14,
          maxOffsetPx: 54,
        });
      }
    }

    if (
      mode === 'thermoluminescence' &&
      options.showPeakMarkers &&
      activeResult?.thermoluminescence
    ) {
      const tl = activeResult.thermoluminescence;
      const toDisp = (k: number) => (tl.temperatureUnit === 'C' ? k - 273.15 : k);
      const unitStr = tl.temperatureUnit === 'C' ? ' °C' : ' K';
      const maxInt = tl.peaks.reduce((m, pk) => Math.max(m, pk.intensity), 1e-9);
      for (const pk of tl.peaks) {
        const px = xScale(toDisp(pk.tmK)) - plotLeft;
        const py = yScale(pk.intensity) - plotTop;
        if (
          !Number.isFinite(px) ||
          !Number.isFinite(py) ||
          px < 4 ||
          px > plotWidth - 4 ||
          py < 4 ||
          py > plotHeight - 4
        ) {
          continue;
        }
        const id = `tl-${pk.index}`;
        labelInputs.push({
          id,
          text: `T_m ${toDisp(pk.tmK).toFixed(0)}${unitStr} (E_a ${pk.eaChenMeanEv.toFixed(2).replace('.', ',')} eV)`,
          anchorX: px,
          anchorY: py,
          priority: 20 + (pk.intensity / maxInt) * 80,
          fontSize: 10,
          preferredSide: 'top',
          minOffsetPx: 16,
          maxOffsetPx: 60,
        });
      }
    }

    const smartLabels = placeSmartLabels(
      grid,
      labelInputs,
      { width: plotWidth, height: plotHeight },
      { margin: 8 },
    );

    return {
      cie,
      cieBox,
      legendItems,
      legendBox,
      eqLine1,
      eqLine2,
      eqBox,
      peakAnchors,
      smartLabels,
    };
  }, [
    activeResult,
    mode,
    options.quenchingView,
    options.showCieInset,
    options.showDeconvolution,
    options.showPeakMarkers,
    plotHeight,
    plotLeft,
    plotTop,
    plotWidth,
    series,
    useLogY,
    xScale,
    yScale,
  ]);

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#1A2234]/40">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeOptions({ ...options, showGrid: !options.showGrid })}
            className={`rounded border px-2 py-1 font-medium ${
              options.showGrid
                ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
            }`}
          >
            Grade
          </button>

          {mode === 'spectrum' && (
            <>
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({ ...options, showPeakMarkers: !options.showPeakMarkers })
                }
                className={`rounded border px-2 py-1 font-medium ${
                  options.showPeakMarkers
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                }`}
              >
                Picos
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({ ...options, showCieInset: !options.showCieInset })
                }
                className={`rounded border px-2 py-1 font-medium ${
                  options.showCieInset
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                }`}
              >
                CIE 1931
              </button>
              {activeResult?.spectrum?.deconvolution && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeOptions({ ...options, showResiduals: !options.showResiduals })
                  }
                  className={`rounded border px-2 py-1 font-medium ${
                    options.showResiduals
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                  }`}
                >
                  Resíduos
                </button>
              )}
            </>
          )}

          {mode === 'quenching' && activeResult?.quenching?.doubleLogFit && (
            <div className="inline-flex overflow-hidden rounded border border-slate-300 dark:border-slate-700">
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({ ...options, quenchingView: 'stern_volmer' })
                }
                className={`px-2 py-1 font-medium ${
                  options.quenchingView === 'stern_volmer'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-600 dark:bg-[#111827] dark:text-slate-300'
                }`}
              >
                F₀/F vs [Q]
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({ ...options, quenchingView: 'double_log' })
                }
                className={`px-2 py-1 font-medium ${
                  options.quenchingView === 'double_log'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-600 dark:bg-[#111827] dark:text-slate-300'
                }`}
              >
                Log–Log (K<sub>a</sub>, n)
              </button>
            </div>
          )}

          {mode === 'lifetime' && (
            <>
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({ ...options, lifetimeLogY: !options.lifetimeLogY })
                }
                className={`rounded border px-2 py-1 font-medium ${
                  options.lifetimeLogY
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                }`}
              >
                Eixo Y Log
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({ ...options, showResiduals: !options.showResiduals })
                }
                className={`rounded border px-2 py-1 font-medium ${
                  options.showResiduals
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
                }`}
              >
                Resíduos
              </button>
            </>
          )}

          {mode === 'thermoluminescence' && (
            <button
              type="button"
              onClick={() =>
                onChangeOptions({ ...options, showPeakMarkers: !options.showPeakMarkers })
              }
              className={`rounded border px-2 py-1 font-medium ${
                options.showPeakMarkers
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300'
              }`}
            >
              T₁ / T<sub>m</sub> / T₂
            </button>
          )}

          {hasCustomZoom && (
            <button
              type="button"
              onClick={() =>
                onChangeOptions({
                  ...options,
                  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
                })
              }
              className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2 py-1 font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/60 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70"
            >
              <RotateCcw className="h-3 w-3" />
              Resetar zoom
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              internalSvgRef.current &&
              exportSvgFile(internalSvgRef.current, {
                widthMm: 160,
                heightMm: 100,
                fileName: `${baseName}_${mode}.svg`,
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
          >
            <Download className="h-3 w-3" />
            SVG
          </button>
          <button
            type="button"
            onClick={() =>
              internalSvgRef.current &&
              void exportPngFile(internalSvgRef.current, {
                widthMm: 160,
                heightMm: 100,
                dpi: 600,
                fileName: `${baseName}_${mode}_600dpi.png`,
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
          >
            <ImageIcon className="h-3 w-3" />
            PNG 600 DPI
          </button>
        </div>
      </div>

      {/* Área SVG (fundo branco padrão publicação) */}
      <div className="p-3 sm:p-4">
        <div className="overflow-hidden rounded-md border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-700/80">
          <svg
            ref={internalSvgRef}
            viewBox={`0 0 ${SVG_WIDTH} ${totalHeight}`}
            className="block h-auto w-full select-none"
            style={{ fontFamily: FONT_FAMILY }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={plotLeft} y={plotTop} width={plotWidth} height={plotHeight} />
              </clipPath>
              <clipPath id={resClipId}>
                <rect
                  x={plotLeft}
                  y={resTop}
                  width={plotWidth}
                  height={Math.max(1, resBottom - resTop)}
                />
              </clipPath>
            </defs>

            <rect
              data-export-bg="true"
              x={0}
              y={0}
              width={SVG_WIDTH}
              height={totalHeight}
              fill="#ffffff"
            />

            {options.title.trim() && (
              <SciText
                text={options.title}
                x={SVG_WIDTH / 2}
                y={22}
                textAnchor="middle"
                fontSize={14}
                fontWeight={600}
                fill="#0f172a"
              />
            )}

            {/* Grade */}
            {options.showGrid && (
              <g stroke="#e2e8f0" strokeWidth={1}>
                {xTicks.map((t) => (
                  <line
                    key={`gx-${t}`}
                    x1={xScale(t)}
                    y1={plotTop}
                    x2={xScale(t)}
                    y2={plotBottom}
                  />
                ))}
                {yGridTicks.map((t) => (
                  <line
                    key={`gy-${t}`}
                    x1={plotLeft}
                    y1={yScale(t)}
                    x2={plotRight}
                    y2={yScale(t)}
                    strokeOpacity={useLogY && !yLabelTicks.includes(t) ? 0.55 : 1}
                  />
                ))}
              </g>
            )}

            {/* Moldura dos eixos */}
            <rect
              x={plotLeft}
              y={plotTop}
              width={plotWidth}
              height={plotHeight}
              fill="none"
              stroke="#0f172a"
              strokeWidth={1.25}
            />

            {/* Ticks eixo X */}
            {xTicks.map((t) => {
              const px = xScale(t);
              return (
                <g key={`xt-${t}`}>
                  <line x1={px} y1={plotBottom} x2={px} y2={plotBottom + 5} stroke="#0f172a" />
                  <text
                    x={px}
                    y={plotBottom + 18}
                    textAnchor="middle"
                    fontSize={11}
                    fill="#334155"
                  >
                    {fmtTick(t, xDomain[1] - xDomain[0])}
                  </text>
                </g>
              );
            })}

            {/* Ticks eixo Y */}
            {yLabelTicks.map((t) => {
              const py = yScale(t);
              return (
                <g key={`yt-${t}`}>
                  <line x1={plotLeft - 5} y1={py} x2={plotLeft} y2={py} stroke="#0f172a" />
                  <text
                    x={plotLeft - 9}
                    y={py + 4}
                    textAnchor="end"
                    fontSize={11}
                    fill="#334155"
                  >
                    {useLogY
                      ? formatLogTickSci(t)
                      : fmtTick(t, yDomain[1] - yDomain[0])}
                  </text>
                </g>
              );
            })}

            {/* Rótulos de eixos */}
            <text
              x={(plotLeft + plotRight) / 2}
              y={plotBottom + 38}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#0f172a"
            >
              {xLabel}
            </text>
            <text
              x={18}
              y={(plotTop + plotBottom) / 2}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#0f172a"
              transform={`rotate(-90, 18, ${(plotTop + plotBottom) / 2})`}
            >
              {yLabel}
            </text>

            {/* Conteúdo recortado na área de plotagem */}
            <g clipPath={`url(#${clipId})`}>
              {/* ===== MODO SPECTRUM ===== */}
              {mode === 'spectrum' &&
                series
                  .filter((s) => s.result.mode === 'spectrum' && s.result.spectrum)
                  .map((s) => {
                    const sp = s.result.spectrum!;
                    const path = buildPath(
                      sp.wavelengthNm,
                      sp.processedIntensity,
                      xScale,
                      yScale,
                    );
                    return (
                      <path
                        key={s.id}
                        d={path}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={s.isActive ? 2.2 : 1.5}
                        opacity={s.isActive ? 1 : 0.75}
                      />
                    );
                  })}

              {/* Deconvolução sobreposta */}
              {mode === 'spectrum' &&
                options.showDeconvolution &&
                activeResult?.spectrum?.deconvolution && (
                  <g>
                    {activeResult.spectrum.deconvolution.components.map((comp, idx) => {
                      const col = DECONV_COLORS[idx % DECONV_COLORS.length];
                      const ysTot = comp.curve.map(
                        (v, i) =>
                          v + activeResult.spectrum!.deconvolution!.localBaselineCurve[i],
                      );
                      const dLine = buildPath(
                        activeResult.spectrum!.deconvolution!.wavelengthNm,
                        ysTot,
                        xScale,
                        yScale,
                      );
                      return (
                        <path
                          key={comp.id}
                          d={dLine}
                          fill="none"
                          stroke={col}
                          strokeWidth={1.6}
                          strokeDasharray="4,3"
                        />
                      );
                    })}
                    <path
                      d={buildPath(
                        activeResult.spectrum.deconvolution.wavelengthNm,
                        activeResult.spectrum.deconvolution.fittedEnvelope,
                        xScale,
                        yScale,
                      )}
                      fill="none"
                      stroke="#111827"
                      strokeWidth={1.8}
                      strokeDasharray="6,3"
                    />
                  </g>
                )}

              {/* Pontos de pico no modo spectrum (dentro do clip das curvas) */}
              {mode === 'spectrum' &&
                options.showPeakMarkers &&
                plotLayout.peakAnchors.map((pt) => (
                  <circle key={pt.id} cx={pt.x} cy={pt.y} r={3.2} fill="#dc2626" />
                ))}

              {/* ===== MODO QUENCHING ===== */}
              {mode === 'quenching' && activeResult?.quenching && (() => {
                const q = activeResult.quenching;
                if (options.quenchingView === 'double_log' && q.doubleLogFit) {
                  const dl = q.doubleLogFit;
                  const fitPath = buildPath(dl.logQ, dl.predictedLogRatio, xScale, yScale);
                  return (
                    <g>
                      <path d={fitPath} fill="none" stroke="#dc2626" strokeWidth={2} />
                      {dl.logQ.map((x, idx) => (
                        <circle
                          key={`dl-${idx}`}
                          cx={xScale(x)}
                          cy={yScale(dl.logRatio[idx])}
                          r={4.2}
                          fill="#2563eb"
                          stroke="#ffffff"
                          strokeWidth={1}
                        />
                      ))}
                    </g>
                  );
                }
                const fitXs = q.points.map((p) => p.concentration);
                const fitYs = q.points.map((p) => p.predictedF0OverF);
                return (
                  <g>
                    <path
                      d={buildPath(fitXs, fitYs, xScale, yScale)}
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth={2}
                    />
                    {q.points.map((pt, idx) => (
                      <circle
                        key={`sv-${idx}`}
                        cx={xScale(pt.concentration)}
                        cy={yScale(pt.f0OverF)}
                        r={4.5}
                        fill="#2563eb"
                        stroke="#ffffff"
                        strokeWidth={1}
                      />
                    ))}
                  </g>
                );
              })()}

              {/* ===== MODO LIFETIME ===== */}
              {mode === 'lifetime' && activeResult?.lifetime && (() => {
                const lt = activeResult.lifetime;
                return (
                  <g>
                    <path
                      d={buildPath(lt.time, lt.rawIntensity, xScale, yScale)}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth={1.6}
                    />
                    <path
                      d={buildPath(lt.fitTime, lt.fitCurve, xScale, yScale)}
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth={2.2}
                    />
                  </g>
                );
              })()}

              {/* ===== MODO THERMOLUMINESCENCE ===== */}
              {mode === 'thermoluminescence' && activeResult?.thermoluminescence && (() => {
                const tl = activeResult.thermoluminescence;
                const toDisp = (k: number) =>
                  tl.temperatureUnit === 'C' ? k - 273.15 : k;
                return (
                  <g>
                    <path
                      d={buildPath(
                        tl.temperatureDisplay,
                        tl.processedIntensity,
                        xScale,
                        yScale,
                      )}
                      fill="none"
                      stroke={activeEntry?.color ?? '#2563eb'}
                      strokeWidth={2.2}
                    />
                    {options.showPeakMarkers &&
                      tl.peaks.map((pk) => {
                        const x1 = xScale(toDisp(pk.t1K));
                        const xm = xScale(toDisp(pk.tmK));
                        const x2 = xScale(toDisp(pk.t2K));
                        const ym = yScale(pk.intensity);
                        const yHalf = yScale(pk.intensity * 0.5);
                        return (
                          <g key={`tl-${pk.index}`}>
                            <line
                              x1={x1}
                              y1={yHalf}
                              x2={x2}
                              y2={yHalf}
                              stroke="#059669"
                              strokeWidth={1.4}
                              strokeDasharray="3,2"
                            />
                            <circle cx={x1} cy={yHalf} r={3} fill="#059669" />
                            <circle cx={x2} cy={yHalf} r={3} fill="#059669" />
                            <circle cx={xm} cy={ym} r={3.8} fill="#dc2626" />
                          </g>
                        );
                      })}
                  </g>
                );
              })()}

              {/* Seleção de zoom por arraste */}
              {dragStartX !== null && dragCurrentX !== null && (
                <rect
                  x={Math.min(dragStartX, dragCurrentX)}
                  y={plotTop}
                  width={Math.abs(dragCurrentX - dragStartX)}
                  height={plotHeight}
                  fill="#3b82f6"
                  fillOpacity={0.14}
                  stroke="#2563eb"
                  strokeDasharray="3,2"
                />
              )}
            </g>

            {/* Camada de rótulos (espectro e termoluminescência) fora do clipPath */}
            {plotLayout.smartLabels.length > 0 && (
              <g transform={`translate(${plotLeft}, ${plotTop})`}>
                {plotLayout.smartLabels.map((lbl) => (
                  <g key={`lbl-${lbl.id}`}>
                    {lbl.leaderLine && (
                      <line
                        x1={lbl.leaderLine.x1}
                        y1={lbl.leaderLine.y1}
                        x2={lbl.leaderLine.x2}
                        y2={lbl.leaderLine.y2}
                        stroke="#64748b"
                        strokeWidth={0.85}
                        strokeDasharray="2,2"
                      />
                    )}
                    <LabelPill
                      x={lbl.x}
                      y={lbl.y}
                      width={lbl.width}
                      height={lbl.height}
                      fillOpacity={0.9}
                    />
                    <SciText
                      text={lbl.text}
                      x={lbl.textX}
                      y={lbl.textY}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={600}
                      fill="#0f172a"
                    />
                  </g>
                ))}
              </g>
            )}

            {/* Anotação da equação Stern-Volmer posicionada adaptativamente */}
            {plotLayout.eqBox && plotLayout.eqLine1 && plotLayout.eqLine2 && (
              <g
                transform={`translate(${plotLeft + plotLayout.eqBox.x}, ${plotTop + plotLayout.eqBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={plotLayout.eqBox.width}
                  height={plotLayout.eqBox.height}
                  rx={4}
                  fill="#ffffff"
                  fillOpacity={0.93}
                  stroke="#cbd5e1"
                />
                <SciText
                  text={plotLayout.eqLine1}
                  x={8}
                  y={15}
                  fontSize={11}
                  fontWeight={600}
                  fill="#0f172a"
                />
                <SciText
                  text={plotLayout.eqLine2}
                  x={8}
                  y={31}
                  fontSize={10}
                  fill="#475569"
                />
              </g>
            )}

            {/* Mini diagrama cromático CIE 1931 e legenda multi-curva posicionados via occupancyGrid */}
            {plotLayout.cie && plotLayout.cieBox && (() => {
              const bx = plotLeft + plotLayout.cieBox.x;
              const by = plotTop + plotLayout.cieBox.y;
              const boxW = plotLayout.cieBox.width;
              const boxH = plotLayout.cieBox.height;
              const cx = (val: number) => bx + 14 + val * 86;
              const cy = (val: number) => by + 84 - val * 74;
              const locusPath =
                cieLocus
                  .map(
                    (pt, idx) =>
                      `${idx === 0 ? 'M' : 'L'}${cx(pt.x).toFixed(1)},${cy(pt.y).toFixed(1)}`,
                  )
                  .join('') + 'Z';
              return (
                <g>
                  <rect
                    x={bx}
                    y={by}
                    width={boxW}
                    height={boxH}
                    rx={5}
                    fill="#ffffff"
                    fillOpacity={0.94}
                    stroke="#cbd5e1"
                  />
                  <path
                    d={locusPath}
                    fill="#f8fafc"
                    stroke="#64748b"
                    strokeWidth={1}
                  />
                  <circle cx={cx(1 / 3)} cy={cy(1 / 3)} r={2} fill="#94a3b8" />
                  <circle
                    cx={cx(plotLayout.cie.x)}
                    cy={cy(plotLayout.cie.y)}
                    r={4.2}
                    fill={plotLayout.cie.hexColor}
                    stroke="#0f172a"
                    strokeWidth={1.1}
                  />
                  <rect
                    x={bx + 8}
                    y={by + 91}
                    width={12}
                    height={12}
                    rx={2}
                    fill={plotLayout.cie.hexColor}
                    stroke="#334155"
                    strokeWidth={0.8}
                  />
                  <text
                    x={bx + 25}
                    y={by + 101}
                    fontSize={9.5}
                    fontWeight={600}
                    fill="#0f172a"
                  >
                    ({plotLayout.cie.x.toFixed(3)}, {plotLayout.cie.y.toFixed(3)})
                  </text>
                </g>
              );
            })()}

            {plotLayout.legendBox && plotLayout.legendItems.length >= 2 && (
              <g
                transform={`translate(${plotLeft + plotLayout.legendBox.x}, ${plotTop + plotLayout.legendBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={plotLayout.legendBox.width}
                  height={plotLayout.legendBox.height}
                  rx={4}
                  fill="#ffffff"
                  fillOpacity={0.92}
                  stroke="#cbd5e1"
                />
                {plotLayout.legendItems.map((item, idx) => {
                  const rowY = 14 + idx * 16;
                  return (
                    <g key={`leg-${item.id}`}>
                      <line
                        x1={8}
                        y1={rowY - 3}
                        x2={24}
                        y2={rowY - 3}
                        stroke={item.color}
                        strokeWidth={item.isActive ? 2.4 : 1.6}
                      />
                      <SciText
                        text={item.shortName}
                        x={29}
                        y={rowY}
                        fontSize={10}
                        fontWeight={item.isActive ? 600 : 400}
                        fill="#0f172a"
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Subgráfico de resíduos com clipPath próprio, ticks limpos e respiro >= 24 px */}
            {showResidualsSubplot && residualData && (
              <g>
                <rect
                  x={plotLeft}
                  y={resTop}
                  width={plotWidth}
                  height={resBottom - resTop}
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth={1}
                />
                {resYTicks.map((t) => {
                  const py = resScaleY(t);
                  const resSpan = resScaleY.domain()[1] - resScaleY.domain()[0];
                  return (
                    <g key={`ryt-${t}`}>
                      <line
                        x1={plotLeft - 4}
                        y1={py}
                        x2={plotLeft}
                        y2={py}
                        stroke="#0f172a"
                      />
                      <text
                        x={plotLeft - 7}
                        y={py + 3}
                        textAnchor="end"
                        fontSize={9.5}
                        fill="#475569"
                      >
                        {fmtTick(t, resSpan)}
                      </text>
                    </g>
                  );
                })}
                <g clipPath={`url(#${resClipId})`}>
                  <line
                    x1={plotLeft}
                    y1={resScaleY(0)}
                    x2={plotRight}
                    y2={resScaleY(0)}
                    stroke="#94a3b8"
                    strokeDasharray="3,2"
                  />
                  <path
                    d={buildPath(residualData.xs, residualData.rs, xScale, resScaleY)}
                    fill="none"
                    stroke="#0f766e"
                    strokeWidth={1.3}
                  />
                </g>
                <text
                  x={18}
                  y={(resTop + resBottom) / 2}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill="#334155"
                  transform={`rotate(-90, 18, ${(resTop + resBottom) / 2})`}
                >
                  Resíduos
                </text>
              </g>
            )}
          </svg>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Arraste horizontalmente sobre o gráfico para dar zoom no eixo X.</span>
          <span>Fundo branco vetorial pronto para publicação.</span>
        </div>
      </div>
    </section>
  );
});
