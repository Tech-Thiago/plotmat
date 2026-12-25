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
import type { ElectrochemResult } from '../../modules/electrochem/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface ElectrochemPlotDisplayOptions {
  showGrid: boolean;
  eisView: 'nyquist' | 'bode';
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_ELECTROCHEM_PLOT_OPTIONS: ElectrochemPlotDisplayOptions = {
  showGrid: true,
  eisView: 'nyquist',
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface ElectrochemPlotSvgProps {
  result: ElectrochemResult;
  color: string;
  options: ElectrochemPlotDisplayOptions;
  onChangeOptions: (next: ElectrochemPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 445;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function fmtTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) > 0 && Math.abs(v) < 1e-3)) {
    return v.toExponential(1).replace('.', ',');
  }
  if (span < 0.25) return v.toFixed(3).replace('.', ',');
  if (span < 3) return v.toFixed(2).replace('.', ',');
  if (span < 30) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
}

interface AxisTickItem {
  value: number;
  pos: number;
  label: string | null;
  isMinor: boolean;
}

/** Formata valor positivo em eixo logarítmico sem jamais arredondar valores < 1 para 0. */
function fmtLogValue(v: number, forcePowerOfTen = false): string {
  if (!Number.isFinite(v) || v <= 0) return '—';
  const exp = Math.round(Math.log10(v));
  if (forcePowerOfTen || Math.abs(v - Math.pow(10, exp)) / v < 1e-9) {
    return `10^{${exp}}`;
  }
  const absV = Math.abs(v);
  if (absV >= 1e4 || absV < 1e-3) {
    return v.toExponential(1).replace('.', ',');
  }
  const mag = Math.floor(Math.log10(absV));
  const dec = mag < 0 ? Math.min(4, -mag + 1) : mag < 1 ? 2 : mag < 2 ? 1 : 0;
  return Number(v.toFixed(dec)).toString().replace('.', ',');
}

/**
 * Ticks limpos para eixos logarítmicos:
 * - Quando o eixo abranger ≥ 2 décadas, rotula APENAS potências inteiras de 10 (`10^{k}`),
 *   mantendo 2..9 × 10^k apenas como traços curtos sem texto.
 * - Quando < 2 décadas, usa candidatos limpos com distância mínima em px.
 */
function buildLogAxisTicks(
  scale: (v: number) => number,
  domain: [number, number],
  isHorizontal: boolean,
): AxisTickItem[] {
  const [dMin, dMax] = domain;
  if (dMin <= 0 || dMax <= dMin) return [];
  const decades = Math.log10(dMax / dMin);
  const expMin = Math.floor(Math.log10(dMin));
  const expMax = Math.ceil(Math.log10(dMax));
  const minPxGap = isHorizontal ? 38 : 20;

  if (decades >= 2) {
    const items: AxisTickItem[] = [];
    for (let k = expMin; k <= expMax; k++) {
      const base = Math.pow(10, k);
      for (let m = 1; m <= 9; m++) {
        const val = m * base;
        if (val < dMin * (1 - 1e-9) || val > dMax * (1 + 1e-9)) continue;
        const isMajor = m === 1;
        items.push({
          value: val,
          pos: scale(val),
          label: isMajor ? fmtLogValue(val, true) : null,
          isMinor: !isMajor,
        });
      }
    }
    let lastLabeledPos = -Infinity;
    const ordered = [...items].sort((a, b) => a.pos - b.pos);
    for (const item of ordered) {
      if (item.label === null) continue;
      if (Math.abs(item.pos - lastLabeledPos) < minPxGap) {
        item.label = null;
      } else {
        lastLabeledPos = item.pos;
      }
    }
    return items;
  }

  const rawCandidates = scaleLinear()
    .domain([dMin, dMax])
    .ticks(6)
    .filter((v) => v >= dMin * (1 - 1e-9) && v <= dMax * (1 + 1e-9) && v > 0);
  const candidates =
    rawCandidates.length >= 2
      ? rawCandidates
      : [dMin, Math.sqrt(dMin * dMax), dMax];

  const sortedByPos = candidates
    .map((v) => ({ value: v, pos: scale(v) }))
    .sort((a, b) => a.pos - b.pos);

  const items: AxisTickItem[] = [];
  let lastLabeledPos = -Infinity;
  for (const c of sortedByPos) {
    const canLabel = Math.abs(c.pos - lastLabeledPos) >= minPxGap;
    items.push({
      value: c.value,
      pos: c.pos,
      label: canLabel ? fmtLogValue(c.value) : null,
      isMinor: !canLabel,
    });
    if (canLabel) lastLabeledPos = c.pos;
  }
  return items;
}

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSciPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toExponential(dec).replace('.', ',');
}

export const ElectrochemPlotSvg = forwardRef<
  SVGSVGElement,
  ElectromagPlotRefProps
>(function ElectrochemPlotSvg(
  { result, color, options, onChangeOptions, activeSampleName = 'electrochem' },
  forwardedRef,
) {
  const internalRef = useRef<SVGSVGElement>(null);
  useImperativeHandle(forwardedRef, () => internalRef.current!, []);
  const clipId = `electrochem-clip-${useId().replace(/:/g, '')}`;

  const [dragStartX, setDragStartX] = useState<number | null>(null);
  const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);

  const effectiveTitle = options.title.trim();
  const hasTitle = effectiveTitle.length > 0;
  const isBode = result.mode === 'eis_randles' && options.eisView === 'bode';

  const margin = {
    top: hasTitle ? 44 : 24,
    right: isBode ? 72 : 28,
    bottom: 56,
    left: 78,
  };
  const plotWidth = SVG_WIDTH - margin.left - margin.right;
  const plotHeight = SVG_HEIGHT - margin.top - margin.bottom;

  // ==========================================================================
  // Layout Modo 1: Extrapolação de Tafel (X = |i| log µA/cm², Y = E V)
  // ==========================================================================
  const tafelLayout = useMemo(() => {
    if (result.mode !== 'tafel' || !result.tafel?.valid) return null;
    const tf = result.tafel;
    const plotPts = tf.points.filter((p) => p.absCurrentUaCm2 > 0);
    if (plotPts.length < 2) return null;

    const absIs = plotPts.map((p) => p.absCurrentUaCm2);
    const pots = plotPts.map((p) => p.potentialV);
    const xMinRaw = Math.min(...absIs, tf.iCorrUaCm2 * 0.5);
    const xMaxRaw = Math.max(...absIs, tf.iCorrUaCm2 * 2);
    const yMinRaw = Math.min(...pots);
    const yMaxRaw = Math.max(...pots);
    const ySpan = Math.max(yMaxRaw - yMinRaw, 1e-4);

    const baseXDomain: [number, number] = [
      Math.max(xMinRaw * 0.65, 1e-4),
      xMaxRaw * 1.6,
    ];
    const baseYDomain: [number, number] = [
      yMinRaw - ySpan * 0.08,
      yMaxRaw + ySpan * 0.1,
    ];

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin &&
      options.axisLimits.xMin > 0
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : baseXDomain;

    const summaryLines = [
      `E_{corr} = ${fmtPt(tf.eCorrV, 4)} V vs. ${tf.referenceElectrode}`,
      `i_{corr} = ${fmtPt(tf.iCorrUaCm2, 2)} µA/cm²`,
      `β_{a} = ${fmtPt(tf.betaAMvPerDec, 1)} mV/dec   |   β_{c} = ${fmtPt(tf.betaCMvPerDec, 1)} mV/dec`,
      `R_{p} = ${fmtPt(tf.polarizationResistanceOhmCm2, 1)} Ω·cm²   |   CR = ${fmtPt(tf.corrosionRateMmYr, 3)} mm/ano`,
    ];

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLog().domain(xDomain).range([0, plotWidth]);
      const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);
      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const expGridPts: GridPoint[] = plotPts.map((p) => ({
        x: xScale(p.absCurrentUaCm2),
        y: yScale(p.potentialV),
      }));
      grid.markPolyline(expGridPts, 1, 6);
      for (const gp of expGridPts) {
        grid.markPoint(gp.x, gp.y, 7);
      }

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.0)),
      );
      const boxW = Math.min(315, Math.max(220, maxW + 24));
      const boxH = summaryLines.length * 16 + 14;
      const preferredOrder: LegendCorner[] = [
        'top-left',
        'bottom-left',
        'top-right',
        'bottom-right',
      ];
      const summaryBox = placeFloatingBox(
        grid,
        { width: boxW, height: boxH },
        bounds,
        { preferredOrder, margin: 10 },
      );

      const cx = xScale(tf.iCorrUaCm2);
      const cy = yScale(tf.eCorrV);
      const labelInputs: SmartLabelInput[] = [];
      if (cx >= 0 && cx <= plotWidth && cy >= 0 && cy <= plotHeight) {
        const txt = `i_{corr} = ${fmtPt(tf.iCorrUaCm2, 1)} µA/cm²`;
        labelInputs.push({
          id: 'tafel-icorr',
          text: txt,
          anchorX: cx,
          anchorY: cy,
          preferredSide: 'right',
          priority: 10,
          width: estimateLabelWidth(txt, 9.6) + 12,
          height: 19,
        });
      }
      const smartLabels = placeSmartLabels(grid, labelInputs, bounds);

      return {
        xScale,
        yScale,
        xDomain,
        yDomain,
        summaryBox,
        smartLabels,
        needsHeadroom: Boolean(summaryBox.needsHeadroom),
      };
    };

    const pass1 = computePass(baseYDomain);
    const finalPass =
      pass1.needsHeadroom && options.axisLimits.yMax === null
        ? computePass([
            baseYDomain[0],
            baseYDomain[1] + (baseYDomain[1] - baseYDomain[0]) * 0.24,
          ])
        : pass1;

    const expPath = plotPts
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${finalPass.xScale(p.absCurrentUaCm2).toFixed(2)} ${finalPass.yScale(p.potentialV).toFixed(2)}`,
      )
      .join(' ');

    const cathLinePath = tf.cathodicLinePoints
      .filter((p) => p.absCurrentUaCm2 > 0)
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${finalPass.xScale(p.absCurrentUaCm2).toFixed(2)} ${finalPass.yScale(p.potentialV).toFixed(2)}`,
      )
      .join(' ');

    const anodLinePath = tf.anodicLinePoints
      .filter((p) => p.absCurrentUaCm2 > 0)
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${finalPass.xScale(p.absCurrentUaCm2).toFixed(2)} ${finalPass.yScale(p.potentialV).toFixed(2)}`,
      )
      .join(' ');

    return {
      ...finalPass,
      tf,
      plotPts,
      expPath,
      cathLinePath,
      anodLinePath,
      summaryLines,
      xTicks: buildLogAxisTicks(finalPass.xScale, finalPass.xDomain, true),
      yTicks: finalPass.yScale.ticks(6),
    };
  }, [result, options.axisLimits, plotWidth, plotHeight]);

  // ==========================================================================
  // Layout Modo 2: Passivação e Pite (X = |i| log µA/cm², Y = E V)
  // ==========================================================================
  const pittingLayout = useMemo(() => {
    if (result.mode !== 'pitting' || !result.pitting?.valid) return null;
    const ptRes = result.pitting;
    const plotPts = ptRes.points.filter((p) => p.absCurrentUaCm2 > 0);
    if (plotPts.length < 2) return null;

    const absIs = plotPts.map((p) => p.absCurrentUaCm2);
    const pots = plotPts.map((p) => p.potentialV);
    const xMinRaw = Math.min(...absIs);
    const xMaxRaw = Math.max(...absIs, ptRes.pittingThresholdUaCm2 * 1.5);
    const yMinRaw = Math.min(...pots);
    const yMaxRaw = Math.max(...pots);
    const ySpan = Math.max(yMaxRaw - yMinRaw, 1e-4);

    const baseXDomain: [number, number] = [
      Math.max(xMinRaw * 0.6, 1e-3),
      xMaxRaw * 1.8,
    ];
    const baseYDomain: [number, number] = [
      yMinRaw - ySpan * 0.08,
      yMaxRaw + ySpan * 0.1,
    ];

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin &&
      options.axisLimits.xMin > 0
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : baseXDomain;

    const summaryLines = [
      `E_{corr} = ${fmtPt(ptRes.eCorrV, 4)} V vs. ${ptRes.referenceElectrode}`,
      ptRes.ePitV !== null
        ? `E_{pit} = ${fmtPt(ptRes.ePitV, 4)} V   |   ΔE_{pass} = ${fmtPt(ptRes.passiveRangeV, 3)} V`
        : `E_{pit}: limiar (${fmtPt(ptRes.pittingThresholdUaCm2, 0)} µA/cm²) não atingido`,
      ptRes.iPassMedianUaCm2 !== null
        ? `i_{pass} (mediana) = ${fmtPt(ptRes.iPassMedianUaCm2, 2)} µA/cm²`
        : `i_{max} = ${fmtPt(ptRes.maxCurrentUaCm2, 1)} µA/cm²`,
    ];

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLog().domain(xDomain).range([0, plotWidth]);
      const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);
      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const expGridPts: GridPoint[] = plotPts.map((p) => ({
        x: xScale(p.absCurrentUaCm2),
        y: yScale(p.potentialV),
      }));
      grid.markPolyline(expGridPts, 1, 6);
      for (const gp of expGridPts) {
        grid.markPoint(gp.x, gp.y, 7);
      }

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.0)),
      );
      const boxW = Math.min(315, Math.max(210, maxW + 24));
      const boxH = summaryLines.length * 16 + 14;
      const preferredOrder: LegendCorner[] = [
        'top-left',
        'bottom-right',
        'bottom-left',
        'top-right',
      ];
      const summaryBox = placeFloatingBox(
        grid,
        { width: boxW, height: boxH },
        bounds,
        { preferredOrder, margin: 10 },
      );

      const labelInputs: SmartLabelInput[] = [];
      if (ptRes.ePitV !== null) {
        const px = xScale(ptRes.pittingThresholdUaCm2);
        const py = yScale(ptRes.ePitV);
        if (px >= 0 && px <= plotWidth && py >= 0 && py <= plotHeight) {
          const txt = `E_{pit} = ${fmtPt(ptRes.ePitV, 3)} V`;
          labelInputs.push({
            id: 'pitting-epit',
            text: txt,
            anchorX: px,
            anchorY: py,
            preferredSide: 'left',
            priority: 10,
            width: estimateLabelWidth(txt, 9.8) + 12,
            height: 19,
          });
        }
      }
      const smartLabels = placeSmartLabels(grid, labelInputs, bounds);

      return {
        xScale,
        yScale,
        xDomain,
        yDomain,
        summaryBox,
        smartLabels,
        needsHeadroom: Boolean(summaryBox.needsHeadroom),
      };
    };

    const pass1 = computePass(baseYDomain);
    const finalPass =
      pass1.needsHeadroom && options.axisLimits.yMax === null
        ? computePass([
            baseYDomain[0],
            baseYDomain[1] + (baseYDomain[1] - baseYDomain[0]) * 0.24,
          ])
        : pass1;

    const expPath = plotPts
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${finalPass.xScale(p.absCurrentUaCm2).toFixed(2)} ${finalPass.yScale(p.potentialV).toFixed(2)}`,
      )
      .join(' ');

    return {
      ...finalPass,
      ptRes,
      plotPts,
      expPath,
      summaryLines,
      xTicks: buildLogAxisTicks(finalPass.xScale, finalPass.xDomain, true),
      yTicks: finalPass.yScale.ticks(6),
    };
  }, [result, options.axisLimits, plotWidth, plotHeight]);

  // ==========================================================================
  // Layout Modo 3A: EIS Nyquist (X = Z', Y = -Z'')
  // ==========================================================================
  const nyquistLayout = useMemo(() => {
    if (
      result.mode !== 'eis_randles' ||
      !result.eisRandles?.valid ||
      options.eisView !== 'nyquist'
    ) {
      return null;
    }
    const eis = result.eisRandles;
    const zUnit = eis.impedanceUnit === 'Ohm*cm2' ? 'Ω·cm²' : 'Ω';
    const cUnit = eis.impedanceUnit === 'Ohm*cm2' ? 'µF/cm²' : 'µF';
    const qUnit = eis.impedanceUnit === 'Ohm*cm2' ? 'S·sⁿ/cm²' : 'S·sⁿ';

    const allX = [
      ...eis.points.map((p) => p.zReal),
      ...eis.curvePoints.map((p) => p.zReal),
    ];
    const allY = [
      ...eis.points.map((p) => p.negZImag),
      ...eis.curvePoints.map((p) => p.negZImag),
    ];

    const xMinRaw = Math.min(0, ...allX);
    const xMaxRaw = Math.max(...allX);
    const yMinRaw = Math.min(0, ...allY);
    const yMaxRaw = Math.max(...allY);
    const xSpan = Math.max(xMaxRaw - xMinRaw, 1e-3);
    const ySpan = Math.max(yMaxRaw - yMinRaw, 1e-3);

    const baseXDomain: [number, number] = [
      xMinRaw - xSpan * 0.04,
      xMaxRaw + xSpan * 0.08,
    ];
    const baseYDomain: [number, number] = [
      yMinRaw - ySpan * 0.06,
      yMaxRaw + ySpan * 0.2,
    ];

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : baseXDomain;

    const summaryLines = [
      `R_{s} = ${fmtPt(eis.rs, 2)} ${zUnit}   |   R_{ct} = ${fmtPt(eis.rct, 1)} ${zUnit}`,
      `Q = ${fmtSciPt(eis.q, 2)} ${qUnit}   |   n = ${fmtPt(eis.n, 3)}`,
      `C_{eff} = ${fmtPt(eis.cEffUfCm2, 1)} ${cUnit}   |   f_{max} = ${fmtPt(eis.fMaxHz, 2)} Hz`,
      `R² = ${fmtPt(eis.r2Complex, 4)}   |   Erro = ${fmtPt(eis.relErrorPct, 2)}%`,
    ];

    // Ponto do ápice em f_max na curva do modelo
    let apexPt = eis.curvePoints[0];
    let bestDiff = Infinity;
    for (const cp of eis.curvePoints) {
      const diff = Math.abs(Math.log10(cp.freqHz) - Math.log10(eis.fMaxHz));
      if (diff < bestDiff) {
        bestDiff = diff;
        apexPt = cp;
      }
    }

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
      const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);
      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const curveGridPts: GridPoint[] = eis.curvePoints.map((cp) => ({
        x: xScale(cp.zReal),
        y: yScale(cp.negZImag),
      }));
      grid.markPolyline(curveGridPts, 1, 6);
      for (const pt of eis.points) {
        grid.markPoint(xScale(pt.zReal), yScale(pt.negZImag), 7);
      }

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.0)),
      );
      const boxW = Math.min(310, Math.max(215, maxW + 24));
      const boxH = summaryLines.length * 16 + 14;
      const preferredOrder: LegendCorner[] = [
        'top-right',
        'top-left',
        'bottom-right',
        'bottom-left',
      ];
      const summaryBox = placeFloatingBox(
        grid,
        { width: boxW, height: boxH },
        bounds,
        { preferredOrder, margin: 10 },
      );

      const labelInputs: SmartLabelInput[] = [];
      if (apexPt) {
        const ax = xScale(apexPt.zReal);
        const ay = yScale(apexPt.negZImag);
        if (ax >= 0 && ax <= plotWidth && ay >= 0 && ay <= plotHeight) {
          const txt = `f_{max} = ${fmtPt(eis.fMaxHz, 2)} Hz`;
          labelInputs.push({
            id: 'eis-fmax',
            text: txt,
            anchorX: ax,
            anchorY: ay,
            preferredSide: 'top',
            priority: 10,
            width: estimateLabelWidth(txt, 9.8) + 12,
            height: 19,
          });
        }
      }
      const smartLabels = placeSmartLabels(grid, labelInputs, bounds);

      return {
        xScale,
        yScale,
        xDomain,
        yDomain,
        summaryBox,
        smartLabels,
        needsHeadroom: Boolean(summaryBox.needsHeadroom),
      };
    };

    const pass1 = computePass(baseYDomain);
    const finalPass =
      pass1.needsHeadroom && options.axisLimits.yMax === null
        ? computePass([
            baseYDomain[0],
            baseYDomain[1] + (baseYDomain[1] - baseYDomain[0]) * 0.25,
          ])
        : pass1;

    const fitPath = eis.curvePoints
      .map(
        (cp, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${finalPass.xScale(cp.zReal).toFixed(2)} ${finalPass.yScale(cp.negZImag).toFixed(2)}`,
      )
      .join(' ');

    return {
      ...finalPass,
      eis,
      zUnit,
      apexPt,
      fitPath,
      summaryLines,
      xTicks: finalPass.xScale.ticks(6),
      yTicks: finalPass.yScale.ticks(6),
    };
  }, [result, options.eisView, options.axisLimits, plotWidth, plotHeight]);

  // ==========================================================================
  // Layout Modo 3B: EIS Bode (X = f log Hz, Y1 = |Z| log, Y2 = -φ ° linear)
  // ==========================================================================
  const bodeLayout = useMemo(() => {
    if (
      result.mode !== 'eis_randles' ||
      !result.eisRandles?.valid ||
      options.eisView !== 'bode'
    ) {
      return null;
    }
    const eis = result.eisRandles;
    const zUnit = eis.impedanceUnit === 'Ohm*cm2' ? 'Ω·cm²' : 'Ω';

    const freqs = eis.points.map((p) => p.freqHz);
    const zMods = [
      ...eis.points.map((p) => p.zMod),
      ...eis.curvePoints.map((p) => p.zMod),
    ].filter((v) => v > 0);
    const negPhases = [
      ...eis.points.map((p) => -p.phaseDeg),
      ...eis.curvePoints.map((p) => -p.phaseDeg),
    ];

    const fMinRaw = Math.min(...freqs);
    const fMaxRaw = Math.max(...freqs);
    const zMinRaw = Math.min(...zMods);
    const zMaxRaw = Math.max(...zMods);
    const pMinRaw = Math.min(0, ...negPhases);
    const pMaxRaw = Math.max(45, ...negPhases);

    const baseXDomain: [number, number] = [fMinRaw * 0.8, fMaxRaw * 1.25];
    const baseZDomain: [number, number] = [
      Math.max(zMinRaw * 0.7, 1e-3),
      zMaxRaw * 1.6,
    ];
    const basePhaseDomain: [number, number] = [
      Math.floor(pMinRaw / 10) * 10,
      Math.min(95, Math.ceil((pMaxRaw + 8) / 10) * 10),
    ];

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin &&
      options.axisLimits.xMin > 0
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : baseXDomain;

    const xScale = scaleLog().domain(xDomain).range([0, plotWidth]);
    const yZScale = scaleLog().domain(baseZDomain).range([plotHeight, 0]);
    const yPhaseScale = scaleLinear()
      .domain(basePhaseDomain)
      .range([plotHeight, 0]);

    const sortedCurve = [...eis.curvePoints].sort(
      (a, b) => a.freqHz - b.freqHz,
    );
    const zPath = sortedCurve
      .map(
        (cp, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xScale(cp.freqHz).toFixed(2)} ${yZScale(cp.zMod).toFixed(2)}`,
      )
      .join(' ');
    const phasePath = sortedCurve
      .map(
        (cp, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xScale(cp.freqHz).toFixed(2)} ${yPhaseScale(-cp.phaseDeg).toFixed(2)}`,
      )
      .join(' ');

    const grid = createOccupancyGrid(plotWidth, plotHeight);
    const bounds = { width: plotWidth, height: plotHeight };
    grid.markPolyline(
      sortedCurve.map((cp) => ({
        x: xScale(cp.freqHz),
        y: yZScale(cp.zMod),
      })),
      1,
      6,
    );
    grid.markPolyline(
      sortedCurve.map((cp) => ({
        x: xScale(cp.freqHz),
        y: yPhaseScale(-cp.phaseDeg),
      })),
      1,
      6,
    );

    const legendBox = placeFloatingBox(
      grid,
      { width: 195, height: 48 },
      bounds,
      { preferredOrder: ['top-right', 'top-left', 'bottom-left', 'bottom-right'], margin: 10 },
    );

    return {
      eis,
      zUnit,
      xScale,
      yZScale,
      yPhaseScale,
      xDomain,
      zDomain: baseZDomain,
      phaseDomain: basePhaseDomain,
      zPath,
      phasePath,
      legendBox,
      xTicks: buildLogAxisTicks(xScale, xDomain, true),
      yZTicks: buildLogAxisTicks(yZScale, baseZDomain, false),
      yPhaseTicks: yPhaseScale.ticks(5),
    };
  }, [result, options.eisView, options.axisLimits, plotWidth, plotHeight]);

  // ==========================================================================
  // Zoom horizontal por arraste no eixo X
  // ==========================================================================
  const activeXScale = useMemo(() => {
    if (tafelLayout) return tafelLayout.xScale;
    if (pittingLayout) return pittingLayout.xScale;
    if (nyquistLayout) return nyquistLayout.xScale;
    if (bodeLayout) return bodeLayout.xScale;
    return null;
  }, [tafelLayout, pittingLayout, nyquistLayout, bodeLayout]);

  const toPlotX = (clientX: number): number => {
    const svg = internalRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const scaleX = SVG_WIDTH / rect.width;
    return (clientX - rect.left) * scaleX - margin.left;
  };

  const handleMouseDown = (e: MouseEvent<SVGRectElement>) => {
    if (!activeXScale) return;
    const px = Math.max(0, Math.min(plotWidth, toPlotX(e.clientX)));
    setDragStartX(px);
    setDragCurrentX(px);
  };

  const handleMouseMove = (e: MouseEvent<SVGRectElement>) => {
    if (dragStartX === null) return;
    const px = Math.max(0, Math.min(plotWidth, toPlotX(e.clientX)));
    setDragCurrentX(px);
  };

  const handleMouseUp = () => {
    if (dragStartX !== null && dragCurrentX !== null && activeXScale) {
      const x1 = Math.min(dragStartX, dragCurrentX);
      const x2 = Math.max(dragStartX, dragCurrentX);
      if (x2 - x1 > 12) {
        const v1 = activeXScale.invert(x1);
        const v2 = activeXScale.invert(x2);
        if (Number.isFinite(v1) && Number.isFinite(v2) && v2 > v1) {
          onChangeOptions({
            ...options,
            axisLimits: { ...options.axisLimits, xMin: v1, xMax: v2 },
          });
        }
      }
    }
    setDragStartX(null);
    setDragCurrentX(null);
  };

  const hasCustomZoom =
    options.axisLimits.xMin !== null || options.axisLimits.xMax !== null;

  const baseName = sanitizeFileNameBase(activeSampleName, 'electrochem');

  const handleQuickSvg = () => {
    if (!internalRef.current) return;
    exportSvgFile(internalRef.current, {
      widthMm: 150,
      heightMm: 100,
      fileName: `${baseName}_${result.mode}.svg`,
    });
  };

  const handleQuickPng = async (dpi: 300 | 600) => {
    if (!internalRef.current) return;
    setBusyExport(`png-${dpi}`);
    try {
      await exportPngFile(internalRef.current, {
        widthMm: 150,
        heightMm: 100,
        dpi,
        fileName: `${baseName}_${result.mode}_${dpi}dpi.png`,
      });
    } finally {
      setBusyExport(null);
    }
  };

  const modeCaption =
    result.mode === 'tafel'
      ? 'Curva de Tafel — E vs. log₁₀|i| (ASTM G102)'
      : result.mode === 'pitting'
        ? 'Polarização Potenciodinâmica — Passivação e Pite (ASTM G61)'
        : options.eisView === 'bode'
          ? 'EIS — Diagrama de Bode (|Z| e −φ vs. Frequência)'
          : 'EIS — Diagrama de Nyquist (−Z″ vs. Z′)';

  return (
    <div className="rounded-lg border border-slate-200/80 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Barra superior de controles rápidos */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {modeCaption} · Arraste horizontalmente para zoom no eixo X
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200">
            <input
              type="checkbox"
              checked={options.showGrid}
              onChange={(e) =>
                onChangeOptions({ ...options, showGrid: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Grade
          </label>

          {hasCustomZoom && (
            <button
              type="button"
              onClick={() =>
                onChangeOptions({
                  ...options,
                  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
                })
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
            >
              <RotateCcw className="h-3 w-3" />
              Resetar zoom
            </button>
          )}

          <button
            type="button"
            onClick={handleQuickSvg}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
          >
            <Download className="h-3 w-3" />
            SVG
          </button>
          <button
            type="button"
            disabled={busyExport !== null}
            onClick={() => void handleQuickPng(300)}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
          >
            <ImageIcon className="h-3 w-3" />
            PNG 300
          </button>
          <button
            type="button"
            disabled={busyExport !== null}
            onClick={() => void handleQuickPng(600)}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
          >
            <ImageIcon className="h-3 w-3" />
            PNG 600
          </button>
        </div>
      </div>

      {/* Canvas SVG */}
      <div className="overflow-x-auto">
        <svg
          ref={internalRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="h-auto w-full select-none"
          style={{ fontFamily: FONT_FAMILY }}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={plotWidth} height={plotHeight} />
            </clipPath>
          </defs>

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
              fontSize={13.5}
              fontWeight={700}
              fill="#0f172a"
            >
              {effectiveTitle}
            </text>
          )}

          {/* ================= MODO 1: TAFEL ================= */}
          {tafelLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {options.showGrid && (
                <g opacity={0.45}>
                  {tafelLayout.xTicks
                    .filter((t) => !t.isMinor)
                    .map((t, i) => (
                      <line
                        key={`gx-${i}`}
                        x1={t.pos}
                        y1={0}
                        x2={t.pos}
                        y2={plotHeight}
                        stroke="#cbd5e1"
                        strokeWidth={0.8}
                      />
                    ))}
                  {tafelLayout.yTicks.map((yt, i) => (
                    <line
                      key={`gy-${i}`}
                      x1={0}
                      y1={tafelLayout.yScale(yt)}
                      x2={plotWidth}
                      y2={tafelLayout.yScale(yt)}
                      stroke="#cbd5e1"
                      strokeWidth={0.8}
                    />
                  ))}
                </g>
              )}

              <g clipPath={`url(#${clipId})`}>
                {/* Curva experimental */}
                <path
                  d={tafelLayout.expPath}
                  fill="none"
                  stroke={color}
                  strokeWidth={1.6}
                  strokeOpacity={0.75}
                />

                {/* Retas extrapoladas de Tafel */}
                <path
                  d={tafelLayout.cathLinePath}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth={1.8}
                  strokeDasharray="5 3"
                />
                <path
                  d={tafelLayout.anodLinePath}
                  fill="none"
                  stroke="#ea580c"
                  strokeWidth={1.8}
                  strokeDasharray="5 3"
                />

                {/* Pontos experimentais (destaque catódico e anódico) */}
                {tafelLayout.plotPts.map((pt) => {
                  const fill =
                    pt.branch === 'cathodic'
                      ? '#0284c7'
                      : pt.branch === 'anodic'
                        ? '#ea580c'
                        : '#ffffff';
                  const stroke =
                    pt.branch === 'cathodic'
                      ? '#0369a1'
                      : pt.branch === 'anodic'
                        ? '#c2410c'
                        : color;
                  return (
                    <circle
                      key={pt.index}
                      cx={tafelLayout.xScale(pt.absCurrentUaCm2)}
                      cy={tafelLayout.yScale(pt.potentialV)}
                      r={pt.branch === 'none' ? 2.6 : 3.6}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={1.3}
                    />
                  );
                })}

                {/* Interseção (i_corr, E_corr) */}
                <circle
                  cx={tafelLayout.xScale(tafelLayout.tf.iCorrUaCm2)}
                  cy={tafelLayout.yScale(tafelLayout.tf.eCorrV)}
                  r={5.5}
                  fill="#dc2626"
                  stroke="#ffffff"
                  strokeWidth={1.8}
                />
              </g>

              {tafelLayout.smartLabels.map((lbl) => (
                <g key={lbl.id}>
                  {lbl.leaderLine && (
                    <line
                      x1={lbl.leaderLine.x1}
                      y1={lbl.leaderLine.y1}
                      x2={lbl.leaderLine.x2}
                      y2={lbl.leaderLine.y2}
                      stroke="#dc2626"
                      strokeWidth={0.9}
                      strokeDasharray="2 2"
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
                    text={lbl.text}
                    x={lbl.textX}
                    y={lbl.textY}
                    textAnchor="middle"
                    fontSize={9.6}
                    fontWeight={600}
                    fill="#991b1b"
                  />
                </g>
              ))}

              {/* Caixa resumo */}
              <g
                transform={`translate(${tafelLayout.summaryBox.x}, ${tafelLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={tafelLayout.summaryBox.width}
                  height={tafelLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {tafelLayout.summaryLines.map((line, i) => (
                  <SciText
                    key={i}
                    text={line}
                    x={10}
                    y={16 + i * 16}
                    fontSize={10}
                    fontWeight={i === 0 ? 700 : 500}
                    fill="#0f172a"
                  />
                ))}
              </g>

              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {tafelLayout.xTicks.map((t, idx) => (
                <g key={`tx-${idx}`} transform={`translate(${t.pos}, ${plotHeight})`}>
                  <line
                    y2={t.isMinor ? 3 : 5}
                    stroke="#334155"
                    strokeWidth={t.isMinor ? 0.8 : 1.1}
                  />
                  {t.label && (
                    <SciText
                      text={t.label}
                      x={0}
                      y={18}
                      textAnchor="middle"
                      fontSize={10.2}
                      fill="#334155"
                    />
                  )}
                </g>
              ))}

              {tafelLayout.yTicks.map((yt, idx) => (
                <g
                  key={`ty-${idx}`}
                  transform={`translate(0, ${tafelLayout.yScale(yt)})`}
                >
                  <line x2={-5} stroke="#334155" strokeWidth={1.1} />
                  <text
                    x={-9}
                    y={3.5}
                    textAnchor="end"
                    fontSize={10.5}
                    fill="#334155"
                  >
                    {fmtTick(
                      yt,
                      tafelLayout.yDomain[1] - tafelLayout.yDomain[0],
                    )}
                  </text>
                </g>
              ))}

              <SciText
                text="Densidade de Corrente |i| (µA/cm²)"
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`Potencial E (V vs. ${tafelLayout.tf.referenceElectrode})`}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>
            </g>
          )}

          {/* ================= MODO 2: PASSIVAÇÃO & PITE ================= */}
          {pittingLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {options.showGrid && (
                <g opacity={0.45}>
                  {pittingLayout.xTicks
                    .filter((t) => !t.isMinor)
                    .map((t, i) => (
                      <line
                        key={`gx-${i}`}
                        x1={t.pos}
                        y1={0}
                        x2={t.pos}
                        y2={plotHeight}
                        stroke="#cbd5e1"
                        strokeWidth={0.8}
                      />
                    ))}
                  {pittingLayout.yTicks.map((yt, i) => (
                    <line
                      key={`gy-${i}`}
                      x1={0}
                      y1={pittingLayout.yScale(yt)}
                      x2={plotWidth}
                      y2={pittingLayout.yScale(yt)}
                      stroke="#cbd5e1"
                      strokeWidth={0.8}
                    />
                  ))}
                </g>
              )}

              <g clipPath={`url(#${clipId})`}>
                {/* Faixa sombreada da região passiva */}
                {pittingLayout.ptRes.passiveWindowUsedV && (
                  <rect
                    x={0}
                    y={pittingLayout.yScale(
                      pittingLayout.ptRes.passiveWindowUsedV[1],
                    )}
                    width={plotWidth}
                    height={Math.max(
                      0,
                      pittingLayout.yScale(
                        pittingLayout.ptRes.passiveWindowUsedV[0],
                      ) -
                        pittingLayout.yScale(
                          pittingLayout.ptRes.passiveWindowUsedV[1],
                        ),
                    )}
                    fill="#10b981"
                    fillOpacity={0.09}
                  />
                )}

                {/* Linha horizontal E_corr */}
                <line
                  x1={0}
                  y1={pittingLayout.yScale(pittingLayout.ptRes.eCorrV)}
                  x2={plotWidth}
                  y2={pittingLayout.yScale(pittingLayout.ptRes.eCorrV)}
                  stroke="#64748b"
                  strokeWidth={1.1}
                  strokeDasharray="4 3"
                />

                {/* Linha vertical limiar de pite */}
                <line
                  x1={pittingLayout.xScale(
                    pittingLayout.ptRes.pittingThresholdUaCm2,
                  )}
                  y1={0}
                  x2={pittingLayout.xScale(
                    pittingLayout.ptRes.pittingThresholdUaCm2,
                  )}
                  y2={plotHeight}
                  stroke="#f59e0b"
                  strokeWidth={1.1}
                  strokeDasharray="4 3"
                />

                {/* Linha horizontal E_pit */}
                {pittingLayout.ptRes.ePitV !== null && (
                  <line
                    x1={0}
                    y1={pittingLayout.yScale(pittingLayout.ptRes.ePitV)}
                    x2={plotWidth}
                    y2={pittingLayout.yScale(pittingLayout.ptRes.ePitV)}
                    stroke="#dc2626"
                    strokeWidth={1.2}
                    strokeDasharray="5 3"
                  />
                )}

                {/* Curva potenciodinâmica */}
                <path
                  d={pittingLayout.expPath}
                  fill="none"
                  stroke={color}
                  strokeWidth={1.9}
                />

                {pittingLayout.plotPts.map((pt) => (
                  <circle
                    key={pt.index}
                    cx={pittingLayout.xScale(pt.absCurrentUaCm2)}
                    cy={pittingLayout.yScale(pt.potentialV)}
                    r={pt.inPassiveRegion ? 3.5 : 2.8}
                    fill={pt.inPassiveRegion ? '#10b981' : '#ffffff'}
                    stroke={pt.inPassiveRegion ? '#047857' : color}
                    strokeWidth={1.3}
                  />
                ))}

                {/* Marcador de E_pit */}
                {pittingLayout.ptRes.ePitV !== null && (
                  <circle
                    cx={pittingLayout.xScale(
                      pittingLayout.ptRes.pittingThresholdUaCm2,
                    )}
                    cy={pittingLayout.yScale(pittingLayout.ptRes.ePitV)}
                    r={5.5}
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth={1.8}
                  />
                )}
              </g>

              {pittingLayout.smartLabels.map((lbl) => (
                <g key={lbl.id}>
                  {lbl.leaderLine && (
                    <line
                      x1={lbl.leaderLine.x1}
                      y1={lbl.leaderLine.y1}
                      x2={lbl.leaderLine.x2}
                      y2={lbl.leaderLine.y2}
                      stroke="#dc2626"
                      strokeWidth={0.9}
                      strokeDasharray="2 2"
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
                    text={lbl.text}
                    x={lbl.textX}
                    y={lbl.textY}
                    textAnchor="middle"
                    fontSize={9.8}
                    fontWeight={600}
                    fill="#991b1b"
                  />
                </g>
              ))}

              {/* Caixa resumo */}
              <g
                transform={`translate(${pittingLayout.summaryBox.x}, ${pittingLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={pittingLayout.summaryBox.width}
                  height={pittingLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {pittingLayout.summaryLines.map((line, i) => (
                  <SciText
                    key={i}
                    text={line}
                    x={10}
                    y={16 + i * 16}
                    fontSize={10}
                    fontWeight={i === 0 ? 700 : 500}
                    fill="#0f172a"
                  />
                ))}
              </g>

              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {pittingLayout.xTicks.map((t, idx) => (
                <g key={`tx-${idx}`} transform={`translate(${t.pos}, ${plotHeight})`}>
                  <line
                    y2={t.isMinor ? 3 : 5}
                    stroke="#334155"
                    strokeWidth={t.isMinor ? 0.8 : 1.1}
                  />
                  {t.label && (
                    <SciText
                      text={t.label}
                      x={0}
                      y={18}
                      textAnchor="middle"
                      fontSize={10.2}
                      fill="#334155"
                    />
                  )}
                </g>
              ))}

              {pittingLayout.yTicks.map((yt, idx) => (
                <g
                  key={`ty-${idx}`}
                  transform={`translate(0, ${pittingLayout.yScale(yt)})`}
                >
                  <line x2={-5} stroke="#334155" strokeWidth={1.1} />
                  <text
                    x={-9}
                    y={3.5}
                    textAnchor="end"
                    fontSize={10.5}
                    fill="#334155"
                  >
                    {fmtTick(
                      yt,
                      pittingLayout.yDomain[1] - pittingLayout.yDomain[0],
                    )}
                  </text>
                </g>
              ))}

              <SciText
                text="Densidade de Corrente |i| (µA/cm²)"
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`Potencial E (V vs. ${pittingLayout.ptRes.referenceElectrode})`}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>
            </g>
          )}

          {/* ================= MODO 3A: EIS NYQUIST ================= */}
          {nyquistLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {options.showGrid && (
                <g opacity={0.45}>
                  {nyquistLayout.xTicks.map((xt, i) => (
                    <line
                      key={`gx-${i}`}
                      x1={nyquistLayout.xScale(xt)}
                      y1={0}
                      x2={nyquistLayout.xScale(xt)}
                      y2={plotHeight}
                      stroke="#cbd5e1"
                      strokeWidth={0.8}
                    />
                  ))}
                  {nyquistLayout.yTicks.map((yt, i) => (
                    <line
                      key={`gy-${i}`}
                      x1={0}
                      y1={nyquistLayout.yScale(yt)}
                      x2={plotWidth}
                      y2={nyquistLayout.yScale(yt)}
                      stroke="#cbd5e1"
                      strokeWidth={0.8}
                    />
                  ))}
                </g>
              )}

              <g clipPath={`url(#${clipId})`}>
                {/* Linhas guia sutis em R_s e R_s + R_ct */}
                <line
                  x1={nyquistLayout.xScale(nyquistLayout.eis.rs)}
                  y1={plotHeight}
                  x2={nyquistLayout.xScale(nyquistLayout.eis.rs)}
                  y2={plotHeight - 18}
                  stroke="#0284c7"
                  strokeWidth={1.5}
                />
                <line
                  x1={nyquistLayout.xScale(
                    nyquistLayout.eis.rs + nyquistLayout.eis.rct,
                  )}
                  y1={plotHeight}
                  x2={nyquistLayout.xScale(
                    nyquistLayout.eis.rs + nyquistLayout.eis.rct,
                  )}
                  y2={plotHeight - 18}
                  stroke="#0284c7"
                  strokeWidth={1.5}
                />

                {/* Curva ajustada Randles-CPE */}
                <path
                  d={nyquistLayout.fitPath}
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth={2}
                />

                {/* Pontos experimentais */}
                {nyquistLayout.eis.points.map((pt) => (
                  <circle
                    key={pt.index}
                    cx={nyquistLayout.xScale(pt.zReal)}
                    cy={nyquistLayout.yScale(pt.negZImag)}
                    r={3.2}
                    fill="#ffffff"
                    stroke={color}
                    strokeWidth={1.5}
                  />
                ))}

                {/* Marcador de f_max no ápice */}
                {nyquistLayout.apexPt && (
                  <circle
                    cx={nyquistLayout.xScale(nyquistLayout.apexPt.zReal)}
                    cy={nyquistLayout.yScale(nyquistLayout.apexPt.negZImag)}
                    r={5}
                    fill="#d97706"
                    stroke="#ffffff"
                    strokeWidth={1.6}
                  />
                )}
              </g>

              {nyquistLayout.smartLabels.map((lbl) => (
                <g key={lbl.id}>
                  {lbl.leaderLine && (
                    <line
                      x1={lbl.leaderLine.x1}
                      y1={lbl.leaderLine.y1}
                      x2={lbl.leaderLine.x2}
                      y2={lbl.leaderLine.y2}
                      stroke="#d97706"
                      strokeWidth={0.9}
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
                    text={lbl.text}
                    x={lbl.textX}
                    y={lbl.textY}
                    textAnchor="middle"
                    fontSize={9.8}
                    fontWeight={600}
                    fill="#92400e"
                  />
                </g>
              ))}

              {/* Caixa resumo */}
              <g
                transform={`translate(${nyquistLayout.summaryBox.x}, ${nyquistLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={nyquistLayout.summaryBox.width}
                  height={nyquistLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {nyquistLayout.summaryLines.map((line, i) => (
                  <SciText
                    key={i}
                    text={line}
                    x={10}
                    y={16 + i * 16}
                    fontSize={10}
                    fontWeight={i === 0 ? 700 : 500}
                    fill="#0f172a"
                  />
                ))}
              </g>

              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {nyquistLayout.xTicks.map((xt, idx) => (
                <g
                  key={`tx-${idx}`}
                  transform={`translate(${nyquistLayout.xScale(xt)}, ${plotHeight})`}
                >
                  <line y2={5} stroke="#334155" strokeWidth={1.1} />
                  <text
                    y={18}
                    textAnchor="middle"
                    fontSize={10.5}
                    fill="#334155"
                  >
                    {fmtTick(
                      xt,
                      nyquistLayout.xDomain[1] - nyquistLayout.xDomain[0],
                    )}
                  </text>
                </g>
              ))}

              {nyquistLayout.yTicks.map((yt, idx) => (
                <g
                  key={`ty-${idx}`}
                  transform={`translate(0, ${nyquistLayout.yScale(yt)})`}
                >
                  <line x2={-5} stroke="#334155" strokeWidth={1.1} />
                  <text
                    x={-9}
                    y={3.5}
                    textAnchor="end"
                    fontSize={10.5}
                    fill="#334155"
                  >
                    {fmtTick(
                      yt,
                      nyquistLayout.yDomain[1] - nyquistLayout.yDomain[0],
                    )}
                  </text>
                </g>
              ))}

              <SciText
                text={`Impedância Real Z′ (${nyquistLayout.zUnit})`}
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`−Impedância Imaginária −Z″ (${nyquistLayout.zUnit})`}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>
            </g>
          )}

          {/* ================= MODO 3B: EIS BODE ================= */}
          {bodeLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {options.showGrid && (
                <g opacity={0.45}>
                  {bodeLayout.xTicks
                    .filter((t) => !t.isMinor)
                    .map((t, i) => (
                      <line
                        key={`gx-${i}`}
                        x1={t.pos}
                        y1={0}
                        x2={t.pos}
                        y2={plotHeight}
                        stroke="#cbd5e1"
                        strokeWidth={0.8}
                      />
                    ))}
                  {bodeLayout.yZTicks
                    .filter((t) => !t.isMinor)
                    .map((t, i) => (
                      <line
                        key={`gy-${i}`}
                        x1={0}
                        y1={t.pos}
                        x2={plotWidth}
                        y2={t.pos}
                        stroke="#cbd5e1"
                        strokeWidth={0.8}
                      />
                    ))}
                </g>
              )}

              <g clipPath={`url(#${clipId})`}>
                {/* Curva ajustada |Z| */}
                <path
                  d={bodeLayout.zPath}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                />
                {/* Curva ajustada -φ */}
                <path
                  d={bodeLayout.phasePath}
                  fill="none"
                  stroke="#d97706"
                  strokeWidth={1.8}
                  strokeDasharray="5 3"
                />

                {/* Pontos experimentais |Z| */}
                {bodeLayout.eis.points.map((pt) => (
                  <circle
                    key={`z-${pt.index}`}
                    cx={bodeLayout.xScale(pt.freqHz)}
                    cy={bodeLayout.yZScale(pt.zMod)}
                    r={3}
                    fill="#ffffff"
                    stroke={color}
                    strokeWidth={1.5}
                  />
                ))}

                {/* Pontos experimentais -φ */}
                {bodeLayout.eis.points.map((pt) => (
                  <rect
                    key={`ph-${pt.index}`}
                    x={bodeLayout.xScale(pt.freqHz) - 2.6}
                    y={bodeLayout.yPhaseScale(-pt.phaseDeg) - 2.6}
                    width={5.2}
                    height={5.2}
                    fill="#ffffff"
                    stroke="#d97706"
                    strokeWidth={1.4}
                  />
                ))}
              </g>

              {/* Legenda Bode */}
              <g
                transform={`translate(${bodeLayout.legendBox.x}, ${bodeLayout.legendBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={bodeLayout.legendBox.width}
                  height={bodeLayout.legendBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                <line
                  x1={10}
                  y1={16}
                  x2={28}
                  y2={16}
                  stroke={color}
                  strokeWidth={2}
                />
                <circle
                  cx={19}
                  cy={16}
                  r={2.8}
                  fill="#ffffff"
                  stroke={color}
                  strokeWidth={1.4}
                />
                <SciText
                  text={`|Z| (${bodeLayout.zUnit})`}
                  x={34}
                  y={19.5}
                  fontSize={10}
                  fontWeight={600}
                  fill="#0f172a"
                />

                <line
                  x1={10}
                  y1={34}
                  x2={28}
                  y2={34}
                  stroke="#d97706"
                  strokeWidth={1.8}
                  strokeDasharray="4 2"
                />
                <rect
                  x={16.5}
                  y={31.5}
                  width={5}
                  height={5}
                  fill="#ffffff"
                  stroke="#d97706"
                  strokeWidth={1.3}
                />
                <SciText
                  text="Ângulo de Fase −φ (°)"
                  x={34}
                  y={37.5}
                  fontSize={10}
                  fontWeight={600}
                  fill="#92400e"
                />
              </g>

              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {/* Eixo X (Frequência log) */}
              {bodeLayout.xTicks.map((t, idx) => (
                <g key={`tx-${idx}`} transform={`translate(${t.pos}, ${plotHeight})`}>
                  <line
                    y2={t.isMinor ? 3 : 5}
                    stroke="#334155"
                    strokeWidth={t.isMinor ? 0.8 : 1.1}
                  />
                  {t.label && (
                    <SciText
                      text={t.label}
                      x={0}
                      y={18}
                      textAnchor="middle"
                      fontSize={10.2}
                      fill="#334155"
                    />
                  )}
                </g>
              ))}

              {/* Eixo Y esquerdo (|Z| log) */}
              {bodeLayout.yZTicks.map((t, idx) => (
                <g key={`ty-${idx}`} transform={`translate(0, ${t.pos})`}>
                  <line
                    x2={t.isMinor ? -3 : -5}
                    stroke="#334155"
                    strokeWidth={t.isMinor ? 0.8 : 1.1}
                  />
                  {t.label && (
                    <SciText
                      text={t.label}
                      x={-9}
                      y={3.5}
                      textAnchor="end"
                      fontSize={10.2}
                      fill="#334155"
                    />
                  )}
                </g>
              ))}

              {/* Eixo Y direito (−φ ° linear) */}
              {bodeLayout.yPhaseTicks.map((pt, idx) => (
                <g
                  key={`ty2-${idx}`}
                  transform={`translate(${plotWidth}, ${bodeLayout.yPhaseScale(pt)})`}
                >
                  <line x2={5} stroke="#d97706" strokeWidth={1.1} />
                  <text
                    x={9}
                    y={3.5}
                    textAnchor="start"
                    fontSize={10.2}
                    fill="#b45309"
                  >
                    {Math.round(pt)}°
                  </text>
                </g>
              ))}

              <SciText
                text="Frequência f (Hz)"
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`Módulo de Impedância |Z| (${bodeLayout.zUnit})`}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>
              <g
                transform={`translate(${plotWidth + 54}, ${plotHeight / 2}) rotate(-90)`}
              >
                <SciText
                  text="Ângulo de Fase −φ (°)"
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={600}
                  fill="#b45309"
                />
              </g>
            </g>
          )}

          {/* Overlay interativo para zoom horizontal por arraste */}
          {activeXScale && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {dragStartX !== null && dragCurrentX !== null && (
                <rect
                  x={Math.min(dragStartX, dragCurrentX)}
                  y={0}
                  width={Math.abs(dragCurrentX - dragStartX)}
                  height={plotHeight}
                  fill="#2563eb"
                  fillOpacity={0.14}
                  stroke="#2563eb"
                  strokeWidth={1}
                  strokeDasharray="3 2"
                />
              )}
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
          )}
        </svg>
      </div>
    </div>
  );
});

type ElectromagPlotRefProps = ElectrochemPlotSvgProps;
