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
import {
  ampsToCurrentUnit,
  voltsToVoltageUnit,
  type ElectromagResult,
} from '../../modules/electromag/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface ElectromagPlotDisplayOptions {
  showGrid: boolean;
  varistorScale: 'loglog' | 'linear';
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_ELECTROMAG_PLOT_OPTIONS: ElectromagPlotDisplayOptions = {
  showGrid: true,
  varistorScale: 'loglog',
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface ElectromagPlotSvgProps {
  result: ElectromagResult;
  color: string;
  options: ElectromagPlotDisplayOptions;
  onChangeOptions: (next: ElectromagPlotDisplayOptions) => void;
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
function fmtLogValue(v: number, isPowerOfTen = false): string {
  if (!Number.isFinite(v) || v <= 0) return '—';
  const exp = Math.round(Math.log10(v));
  if (isPowerOfTen || Math.abs(v - Math.pow(10, exp)) / v < 1e-9) {
    if (exp >= -2 && exp <= 3) {
      return exp < 0
        ? v.toFixed(-exp).replace('.', ',')
        : String(Math.round(v));
    }
    return `10^{${exp}}`;
  }
  const absV = Math.abs(v);
  if (absV >= 1e4 || absV < 1e-3) {
    return v.toExponential(1).replace('.', ',');
  }
  const mag = Math.floor(Math.log10(absV));
  const dec = mag < 0 ? Math.min(4, -mag + 1) : mag < 1 ? 2 : mag < 2 ? 1 : 0;
  const fixed = Number(v.toFixed(dec)).toString();
  return fixed.replace('.', ',');
}

/**
 * Gera ticks limpos para eixos lineares ou logarítmicos:
 * - Log com ≥ 2 décadas: rotula apenas potências inteiras de 10 (10^k); 2..9×10^k ficam como traços curtos sem rótulo.
 * - Log com < 2 décadas: usa valores limpos espaçados garantindo distância mínima em px (36 px no X, 18 px no Y).
 */
function buildIvAxisTicks(
  scale: (v: number) => number,
  domain: [number, number],
  isLog: boolean,
  isHorizontal: boolean,
  linearTicks: readonly number[],
): AxisTickItem[] {
  const [dMin, dMax] = domain;
  if (!isLog) {
    const span = dMax - dMin;
    return linearTicks.map((v) => ({
      value: v,
      pos: scale(v),
      label: fmtTick(v, span),
      isMinor: false,
    }));
  }

  if (dMin <= 0 || dMax <= dMin) return [];
  const decades = Math.log10(dMax / dMin);
  const expMin = Math.floor(Math.log10(dMin));
  const expMax = Math.ceil(Math.log10(dMax));
  const minPxGap = isHorizontal ? 36 : 18;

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
    // Garante distância mínima mesmo entre potências de 10 muito próximas (caso extremo de muitas décadas)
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

  // < 2 décadas: candidatos limpos (passos 1, 2, 5 via scaleLinear) respeitando distância mínima em px
  const rawCandidates = scaleLinear()
    .domain([dMin, dMax])
    .ticks(7)
    .filter((v) => v >= dMin * (1 - 1e-9) && v <= dMax * (1 + 1e-9) && v > 0);

  const candidates =
    rawCandidates.length >= 2 ? rawCandidates : [dMin, Math.sqrt(dMin * dMax), dMax];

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
    if (canLabel) {
      lastLabeledPos = c.pos;
    }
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

function fmtHysteresisArea(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const absV = Math.abs(v);
  if (absV === 0) return '0,00';
  if (absV >= 1000) return Math.round(v).toLocaleString('pt-BR');
  if (absV >= 10) return v.toFixed(1).replace('.', ',');
  if (absV >= 0.01) return v.toFixed(3).replace('.', ',');
  return v.toExponential(2).replace('.', ',');
}

export const ElectromagPlotSvg = forwardRef<
  SVGSVGElement,
  ElectromagPlotSvgProps
>(function ElectromagPlotSvg(
  { result, color, options, onChangeOptions, activeSampleName = 'electromag' },
  forwardedRef,
) {
  const internalRef = useRef<SVGSVGElement>(null);
  useImperativeHandle(forwardedRef, () => internalRef.current!, []);
  const clipId = `electromag-clip-${useId().replace(/:/g, '')}`;

  const [dragStartX, setDragStartX] = useState<number | null>(null);
  const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);

  const effectiveTitle = options.title.trim();
  const hasTitle = effectiveTitle.length > 0;
  const margin = {
    top: hasTitle ? 44 : 24,
    right: 28,
    bottom: 56,
    left: 78,
  };
  const plotWidth = SVG_WIDTH - margin.left - margin.right;
  const plotHeight = SVG_HEIGHT - margin.top - margin.bottom;

  // ==========================================================================
  // Layout Modo 1: Curva I–V (Ôhmico ou Varistor)
  // ==========================================================================
  const ivLayout = useMemo(() => {
    if (result.mode !== 'iv_curve' || !result.ivCurve?.valid) return null;
    const iv = result.ivCurve;
    const isVaristor = iv.ivModel === 'varistor';
    const isLogLog = isVaristor && options.varistorScale === 'loglog';

    const plotPts = isLogLog
      ? iv.points.filter((p) => p.voltage > 0 && p.current > 0)
      : iv.points;
    if (plotPts.length < 2) return null;

    const xs = plotPts.map((p) => p.voltage);
    const ys = plotPts.map((p) => p.current);

    const xMinRaw = Math.min(...xs);
    const xMaxRaw = Math.max(...xs);
    const yMinRaw = Math.min(...ys);
    const yMaxRaw = Math.max(...ys);

    const xSpan = Math.max(xMaxRaw - xMinRaw, 1e-6);
    const ySpan = Math.max(yMaxRaw - yMinRaw, 1e-6);

    const baseXDomain: [number, number] = isLogLog
      ? [Math.max(xMinRaw * 0.94, 1e-6), xMaxRaw * 1.06]
      : [xMinRaw - xSpan * 0.06, xMaxRaw + xSpan * 0.06];

    const baseYDomain: [number, number] = isLogLog
      ? [Math.max(yMinRaw * 0.65, 1e-6), yMaxRaw * 1.5]
      : [yMinRaw - ySpan * 0.12, yMaxRaw + ySpan * 0.12];

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin
        ? isLogLog
          ? [
              Math.max(options.axisLimits.xMin, 1e-6),
              Math.max(options.axisLimits.xMax, 2e-6),
            ]
          : [options.axisLimits.xMin, options.axisLimits.xMax]
        : baseXDomain;

    const yDomainBase: [number, number] =
      options.axisLimits.yMin !== null &&
      options.axisLimits.yMax !== null &&
      options.axisLimits.yMax > options.axisLimits.yMin
        ? isLogLog
          ? [
              Math.max(options.axisLimits.yMin, 1e-6),
              Math.max(options.axisLimits.yMax, 2e-6),
            ]
          : [options.axisLimits.yMin, options.axisLimits.yMax]
        : baseYDomain;

    const summaryLines: string[] = [];
    if (!isVaristor) {
      summaryLines.push(
        `R = ${fmtPt(iv.resistanceOhm, 2)} ± ${fmtPt(iv.resistanceOhmStdErr, 2)} Ω`,
      );
      if (iv.conductanceS !== null) {
        summaryLines.push(
          `G = ${fmtPt(iv.conductanceS * 1e3, 2)} mS   |   R^{2} = ${fmtPt(iv.r2, 4)}`,
        );
      }
      if (iv.resistivityOhmCm !== null && iv.conductivitySCm !== null) {
        summaryLines.push(
          `ρ = ${fmtPt(iv.resistivityOhmCm, 2)} Ω·cm   |   σ = ${fmtPt(iv.conductivitySCm, 3)} S/cm`,
        );
      }
    } else {
      summaryLines.push(
        `α = ${fmtPt(iv.alpha, 2)} ± ${fmtPt(iv.alphaStdErr, 2)}   |   R^{2} = ${fmtPt(iv.r2, 4)}`,
      );
      if (iv.breakdownVoltageV !== null) {
        const refTag =
          Math.abs(iv.referenceCurrentMa - 1) < 1e-6
            ? '1mA'
            : `${fmtPt(iv.referenceCurrentMa, 1)}mA`;
        summaryLines.push(`V_{${refTag}} = ${fmtPt(iv.breakdownVoltageV, 2)} V`);
      }
      if (iv.breakdownFieldVmm !== null) {
        summaryLines.push(`E_{b} = ${fmtPt(iv.breakdownFieldVmm, 1)} V/mm`);
      }
    }

    const vRefDisplay =
      isVaristor && iv.breakdownVoltageV !== null
        ? voltsToVoltageUnit(iv.breakdownVoltageV, iv.voltageUnit)
        : null;
    const iRefDisplay = isVaristor
      ? ampsToCurrentUnit(iv.referenceCurrentMa * 1e-3, iv.currentUnit)
      : null;

    const computePass = (yDomain: [number, number]) => {
      const xScale = isLogLog
        ? scaleLog().domain(xDomain).range([0, plotWidth])
        : scaleLinear().domain(xDomain).range([0, plotWidth]);
      const yScale = isLogLog
        ? scaleLog().domain(yDomain).range([plotHeight, 0])
        : scaleLinear().domain(yDomain).range([plotHeight, 0]);

      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const curvePts: GridPoint[] = iv.curvePoints
        .filter((cp) => (!isLogLog ? true : cp.voltage > 0 && cp.current > 0))
        .map((cp) => ({
          x: xScale(cp.voltage),
          y: yScale(cp.current),
        }));
      grid.markPolyline(curvePts, 1, 6);

      for (const pt of plotPts) {
        grid.markPoint(xScale(pt.voltage), yScale(pt.current), 8);
      }

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.2)),
      );
      const boxW = Math.min(275, Math.max(185, maxW + 24));
      const boxH = summaryLines.length * 16 + 14;
      const preferredOrder: LegendCorner[] = [
        'top-left',
        'bottom-right',
        'top-right',
        'bottom-left',
      ];
      const summaryBox = placeFloatingBox(
        grid,
        { width: boxW, height: boxH },
        bounds,
        { preferredOrder, margin: 10 },
      );

      const labelInputs: SmartLabelInput[] = [];
      if (
        isVaristor &&
        vRefDisplay !== null &&
        iRefDisplay !== null &&
        (!isLogLog || (vRefDisplay > 0 && iRefDisplay > 0))
      ) {
        const vx = xScale(vRefDisplay);
        const vy = yScale(iRefDisplay);
        if (vx >= 0 && vx <= plotWidth && vy >= 0 && vy <= plotHeight) {
          const refTag =
            Math.abs(iv.referenceCurrentMa - 1) < 1e-6
              ? '1mA'
              : `${fmtPt(iv.referenceCurrentMa, 1)}mA`;
          const txt = `V_{${refTag}} = ${fmtPt(iv.breakdownVoltageV, 1)} V`;
          labelInputs.push({
            id: 'v-ref',
            text: txt,
            anchorX: vx,
            anchorY: vy,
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
        summaryLines,
        smartLabels,
        needsHeadroom: Boolean(summaryBox.needsHeadroom),
      };
    };

    const pass1 = computePass(yDomainBase);
    const finalPass =
      pass1.needsHeadroom && options.axisLimits.yMax === null
        ? computePass([
            yDomainBase[0],
            isLogLog
              ? yDomainBase[1] * 2.2
              : yDomainBase[1] + (yDomainBase[1] - yDomainBase[0]) * 0.24,
          ])
        : pass1;

    const xTicks = buildIvAxisTicks(
      finalPass.xScale,
      finalPass.xDomain,
      isLogLog,
      true,
      finalPass.xScale.ticks(6),
    );
    const yTicks = buildIvAxisTicks(
      finalPass.yScale,
      finalPass.yDomain,
      isLogLog,
      false,
      finalPass.yScale.ticks(6),
    );

    return {
      ...finalPass,
      iv,
      isVaristor,
      isLogLog,
      plotPts,
      vRefDisplay,
      iRefDisplay,
      xTicks,
      yTicks,
    };
  }, [result, options.varistorScale, options.axisLimits, plotWidth, plotHeight]);

  // ==========================================================================
  // Layout Modo 2: Condutividade Arrhenius (X = 1000/T, Y = ln(σ·T) ou ln(σ))
  // ==========================================================================
  const arrheniusLayout = useMemo(() => {
    if (result.mode !== 'arrhenius_cond' || !result.arrheniusCond?.valid) {
      return null;
    }
    const ar = result.arrheniusCond;
    const xs = ar.points.map((p) => p.invTemp1000K);
    const ys = ar.points.map((p) => p.lnY);

    const xMinRaw = Math.min(...xs);
    const xMaxRaw = Math.max(...xs);
    const yMinRaw = Math.min(...ys);
    const yMaxRaw = Math.max(...ys);
    const xPad = Math.max((xMaxRaw - xMinRaw) * 0.08, 0.05);
    const yPad = Math.max((yMaxRaw - yMinRaw) * 0.14, 0.2);

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : [xMinRaw - xPad, xMaxRaw + xPad];

    const yDomainBase: [number, number] =
      options.axisLimits.yMin !== null &&
      options.axisLimits.yMax !== null &&
      options.axisLimits.yMax > options.axisLimits.yMin
        ? [options.axisLimits.yMin, options.axisLimits.yMax]
        : [yMinRaw - yPad, yMaxRaw + yPad];

    const summaryLines: string[] = [
      `E_{a} = ${fmtPt(ar.activationEnergyEv, 3)} ± ${fmtPt(ar.activationEnergyEvStdErr, 3)} eV`,
      `E_{a} = ${fmtPt(ar.activationEnergyKjMol, 2)} kJ/mol   |   R^{2} = ${fmtPt(ar.r2, 4)}`,
      `σ_{0} = ${fmtSciPt(ar.preExponentialSigma0, 2)} ${ar.preExponentialUnit}`,
    ];

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
      const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);
      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const curvePts: GridPoint[] = ar.curvePoints.map((cp) => ({
        x: xScale(cp.invTemp1000K),
        y: yScale(cp.lnY),
      }));
      grid.markPolyline(curvePts, 1, 6);

      for (const pt of ar.points) {
        grid.markPoint(xScale(pt.invTemp1000K), yScale(pt.lnY), 8);
      }

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.2)),
      );
      const boxW = Math.min(280, Math.max(195, maxW + 24));
      const boxH = summaryLines.length * 16 + 14;
      const summaryBox = placeFloatingBox(
        grid,
        { width: boxW, height: boxH },
        bounds,
        {
          preferredOrder: [
            'top-right',
            'bottom-left',
            'top-left',
            'bottom-right',
          ],
          margin: 10,
        },
      );

      return {
        xScale,
        yScale,
        xDomain,
        yDomain,
        summaryBox,
        summaryLines,
        needsHeadroom: Boolean(summaryBox.needsHeadroom),
      };
    };

    const pass1 = computePass(yDomainBase);
    const finalPass =
      pass1.needsHeadroom && options.axisLimits.yMax === null
        ? computePass([
            yDomainBase[0],
            yDomainBase[1] + (yDomainBase[1] - yDomainBase[0]) * 0.24,
          ])
        : pass1;

    return {
      ...finalPass,
      ar,
    };
  }, [result, options.axisLimits, plotWidth, plotHeight]);

  // ==========================================================================
  // Layout Modo 3: Laço de Histerese Magnética (M–H / B–H)
  // ==========================================================================
  const hysteresisLayout = useMemo(() => {
    if (result.mode !== 'hysteresis_mh' || !result.hysteresisMH?.valid) {
      return null;
    }
    const hy = result.hysteresisMH;
    const xs = hy.points.map((p) => p.field);
    const ys = hy.points.map((p) => p.magnetization);

    const xMinRaw = Math.min(...xs);
    const xMaxRaw = Math.max(...xs);
    const yMinRaw = Math.min(...ys);
    const yMaxRaw = Math.max(...ys);

    const xPad = Math.max((xMaxRaw - xMinRaw) * 0.08, 1);
    const yPad = Math.max((yMaxRaw - yMinRaw) * 0.14, 1);

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : [xMinRaw - xPad, xMaxRaw + xPad];

    const yDomainBase: [number, number] =
      options.axisLimits.yMin !== null &&
      options.axisLimits.yMax !== null &&
      options.axisLimits.yMax > options.axisLimits.yMin
        ? [options.axisLimits.yMin, options.axisLimits.yMax]
        : [yMinRaw - yPad, yMaxRaw + yPad];

    const symM = hy.curveType === 'BH' ? 'B' : 'M';
    const summaryLines: string[] = [
      `${symM}_{s} = ${fmtPt(hy.ms, 2)} ${hy.magUnit}   |   ${symM}_{r} = ${fmtPt(hy.mr, 2)} ${hy.magUnit}`,
      `H_{c} = ${fmtPt(hy.hc, 1)} ${hy.fieldUnit}   |   S = ${fmtPt(hy.squarenessRatio, 3)}`,
      `Área = ${fmtHysteresisArea(hy.loopArea)} ${hy.loopAreaUnit}`,
    ];

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
      const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);
      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const loopPts: GridPoint[] = hy.points.map((p) => ({
        x: xScale(p.field),
        y: yScale(p.magnetization),
      }));
      grid.markPolyline(loopPts, 1, 6);

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.2)),
      );
      const boxW = Math.min(290, Math.max(200, maxW + 24));
      const boxH = summaryLines.length * 16 + 14;
      const summaryBox = placeFloatingBox(
        grid,
        { width: boxW, height: boxH },
        bounds,
        {
          preferredOrder: [
            'top-left',
            'bottom-right',
            'top-right',
            'bottom-left',
          ],
          margin: 10,
        },
      );

      const labelInputs: SmartLabelInput[] = [];
      const x0 = xScale(0);
      const y0 = yScale(0);

      if (hy.mrPlus !== null && x0 >= 0 && x0 <= plotWidth) {
        const py = yScale(hy.mrPlus);
        if (py >= 0 && py <= plotHeight) {
          const txt = `+${symM}_{r} = ${fmtPt(hy.mrPlus, 1)}`;
          labelInputs.push({
            id: 'mr-plus',
            text: txt,
            anchorX: x0,
            anchorY: py,
            preferredSide: 'left',
            priority: 10,
            width: estimateLabelWidth(txt, 9.5) + 12,
            height: 18,
          });
        }
      }
      if (hy.mrMinus !== null && x0 >= 0 && x0 <= plotWidth) {
        const py = yScale(hy.mrMinus);
        if (py >= 0 && py <= plotHeight) {
          const txt = `−${symM}_{r} = ${fmtPt(hy.mrMinus, 1)}`;
          labelInputs.push({
            id: 'mr-minus',
            text: txt,
            anchorX: x0,
            anchorY: py,
            preferredSide: 'right',
            priority: 8,
            width: estimateLabelWidth(txt, 9.5) + 12,
            height: 18,
          });
        }
      }
      if (hy.hcPlus !== null && y0 >= 0 && y0 <= plotHeight) {
        const px = xScale(hy.hcPlus);
        if (px >= 0 && px <= plotWidth) {
          const txt = `+H_{c} = ${fmtPt(hy.hcPlus, 1)}`;
          labelInputs.push({
            id: 'hc-plus',
            text: txt,
            anchorX: px,
            anchorY: y0,
            preferredSide: 'right',
            priority: 9,
            width: estimateLabelWidth(txt, 9.5) + 12,
            height: 18,
          });
        }
      }
      if (hy.hcMinus !== null && y0 >= 0 && y0 <= plotHeight) {
        const px = xScale(hy.hcMinus);
        if (px >= 0 && px <= plotWidth) {
          const txt = `−H_{c} = ${fmtPt(hy.hcMinus, 1)}`;
          labelInputs.push({
            id: 'hc-minus',
            text: txt,
            anchorX: px,
            anchorY: y0,
            preferredSide: 'left',
            priority: 7,
            width: estimateLabelWidth(txt, 9.5) + 12,
            height: 18,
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
        summaryLines,
        smartLabels,
        needsHeadroom: Boolean(summaryBox.needsHeadroom),
      };
    };

    const pass1 = computePass(yDomainBase);
    const finalPass =
      pass1.needsHeadroom && options.axisLimits.yMax === null
        ? computePass([
            yDomainBase[0],
            yDomainBase[1] + (yDomainBase[1] - yDomainBase[0]) * 0.24,
          ])
        : pass1;

    return {
      ...finalPass,
      hy,
      symM,
    };
  }, [result, options.axisLimits, plotWidth, plotHeight]);

  const activeXScale =
    ivLayout?.xScale ??
    arrheniusLayout?.xScale ??
    hysteresisLayout?.xScale ??
    null;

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
    if (!activeXScale) return;
    const x = toLocalPlotX(e);
    setDragStartX(x);
    setDragCurrentX(x);
  };

  const handleMouseMove = (e: MouseEvent<SVGRectElement>) => {
    if (dragStartX === null) return;
    setDragCurrentX(toLocalPlotX(e));
  };

  const handleMouseUp = () => {
    if (activeXScale && dragStartX !== null && dragCurrentX !== null) {
      const px0 = Math.min(dragStartX, dragCurrentX);
      const px1 = Math.max(dragStartX, dragCurrentX);
      if (px1 - px0 >= 14) {
        onChangeOptions({
          ...options,
          axisLimits: {
            ...options.axisLimits,
            xMin: activeXScale.invert(px0),
            xMax: activeXScale.invert(px1),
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
    const base = sanitizeFileNameBase(activeSampleName, 'electromag');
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
      const base = sanitizeFileNameBase(activeSampleName, 'electromag');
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

  return (
    <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      {/* Barra superior de controles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={options.showGrid}
              onChange={(e) =>
                onChangeOptions({ ...options, showGrid: e.target.checked })
              }
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
            />
            Grade
          </label>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            Arraste horizontalmente no gráfico para ampliar o eixo X
          </span>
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

      {/* SVG Principal */}
      <div className="overflow-hidden rounded-md border border-slate-200/70 bg-white dark:border-slate-800">
        <svg
          ref={internalRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="block h-auto w-full select-none"
          style={{ fontFamily: FONT_FAMILY }}
          role="img"
          aria-label={`Gráfico de Propriedades Elétricas e Magnéticas — ${result.mode}`}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={plotWidth} height={plotHeight} />
            </clipPath>
          </defs>

          {/* Fundo branco obrigatório para exportação */}
          <rect
            data-export-bg="true"
            x={0}
            y={0}
            width={SVG_WIDTH}
            height={SVG_HEIGHT}
            fill="#ffffff"
          />

          {/* Título literal (<text>) */}
          {hasTitle && (
            <text
              x={SVG_WIDTH / 2}
              y={24}
              textAnchor="middle"
              fontSize={13.5}
              fontWeight={700}
              fill="#0f172a"
            >
              {effectiveTitle}
            </text>
          )}

          {/* ==================== MODO 1: CURVA I–V ==================== */}
          {ivLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {/* Grade */}
              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3 3">
                  {ivLayout.xTicks
                    .filter((t) => !t.isMinor)
                    .map((t, idx) => (
                      <line
                        key={`gx-${idx}`}
                        x1={t.pos}
                        y1={0}
                        x2={t.pos}
                        y2={plotHeight}
                      />
                    ))}
                  {ivLayout.yTicks
                    .filter((t) => !t.isMinor)
                    .map((t, idx) => (
                      <line
                        key={`gy-${idx}`}
                        x1={0}
                        y1={t.pos}
                        x2={plotWidth}
                        y2={t.pos}
                      />
                    ))}
                </g>
              )}

              {/* Área clipada */}
              <g clipPath={`url(#${clipId})`}>
                {/* Eixos centrais em 0 no modo ôhmico bipolar */}
                {!ivLayout.isLogLog &&
                  ivLayout.xDomain[0] < 0 &&
                  ivLayout.xDomain[1] > 0 && (
                    <line
                      x1={ivLayout.xScale(0)}
                      y1={0}
                      x2={ivLayout.xScale(0)}
                      y2={plotHeight}
                      stroke="#cbd5e1"
                      strokeWidth={1}
                      strokeDasharray="4 3"
                    />
                  )}
                {!ivLayout.isLogLog &&
                  ivLayout.yDomain[0] < 0 &&
                  ivLayout.yDomain[1] > 0 && (
                    <line
                      x1={0}
                      y1={ivLayout.yScale(0)}
                      x2={plotWidth}
                      y2={ivLayout.yScale(0)}
                      stroke="#cbd5e1"
                      strokeWidth={1}
                      strokeDasharray="4 3"
                    />
                  )}

                {/* Linhas tracejadas de ruptura (V_ref, I_ref) no varistor */}
                {ivLayout.isVaristor &&
                  ivLayout.vRefDisplay !== null &&
                  ivLayout.iRefDisplay !== null &&
                  (!ivLayout.isLogLog ||
                    (ivLayout.vRefDisplay > 0 && ivLayout.iRefDisplay > 0)) && (
                    <g
                      stroke="#d97706"
                      strokeWidth={1.1}
                      strokeDasharray="4 3"
                    >
                      <line
                        x1={ivLayout.xScale(ivLayout.vRefDisplay)}
                        y1={ivLayout.yScale(ivLayout.iRefDisplay)}
                        x2={ivLayout.xScale(ivLayout.vRefDisplay)}
                        y2={plotHeight}
                      />
                      <line
                        x1={0}
                        y1={ivLayout.yScale(ivLayout.iRefDisplay)}
                        x2={ivLayout.xScale(ivLayout.vRefDisplay)}
                        y2={ivLayout.yScale(ivLayout.iRefDisplay)}
                      />
                      <circle
                        cx={ivLayout.xScale(ivLayout.vRefDisplay)}
                        cy={ivLayout.yScale(ivLayout.iRefDisplay)}
                        r={4.5}
                        fill="#ffffff"
                        stroke="#d97706"
                        strokeWidth={2}
                      />
                    </g>
                  )}

                {/* Curva ajustada */}
                {ivLayout.iv.curvePoints.length >= 2 && (
                  <path
                    d={ivLayout.iv.curvePoints
                      .filter((cp) =>
                        !ivLayout.isLogLog
                          ? true
                          : cp.voltage > 0 && cp.current > 0,
                      )
                      .map(
                        (cp, i) =>
                          `${i === 0 ? 'M' : 'L'} ${ivLayout.xScale(cp.voltage).toFixed(2)} ${ivLayout.yScale(cp.current).toFixed(2)}`,
                      )
                      .join(' ')}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.2}
                  />
                )}

                {/* Pontos experimentais */}
                {ivLayout.plotPts.map((pt) => {
                  const px = ivLayout.xScale(pt.voltage);
                  const py = ivLayout.yScale(pt.current);
                  const inWin = pt.inFitWindow;
                  return (
                    <circle
                      key={pt.index}
                      cx={px}
                      cy={py}
                      r={inWin ? 4.2 : 3.6}
                      fill={inWin ? color : '#ffffff'}
                      stroke={inWin ? '#ffffff' : '#64748b'}
                      strokeWidth={inWin ? 1.2 : 1.5}
                    />
                  );
                })}
              </g>

              {/* Smart Labels (V_ref) */}
              {ivLayout.smartLabels.map((lbl) => (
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
                    fontSize={9.6}
                    fontWeight={600}
                    fill="#92400e"
                  />
                </g>
              ))}

              {/* Caixa resumo */}
              <g
                transform={`translate(${ivLayout.summaryBox.x}, ${ivLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={ivLayout.summaryBox.width}
                  height={ivLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {ivLayout.summaryLines.map((line, i) => (
                  <SciText
                    key={i}
                    text={line}
                    x={10}
                    y={16 + i * 16}
                    fontSize={10.2}
                    fontWeight={i === 0 ? 700 : 500}
                    fill="#0f172a"
                  />
                ))}
              </g>

              {/* Moldura dos eixos */}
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
              {ivLayout.xTicks.map((t, idx) => (
                <g key={`tx-${idx}`} transform={`translate(${t.pos}, ${plotHeight})`}>
                  <line
                    y2={t.isMinor ? 3 : 5}
                    stroke={t.isMinor ? '#94a3b8' : '#334155'}
                    strokeWidth={t.isMinor ? 0.9 : 1.1}
                  />
                  {t.label !== null && (
                    <SciText
                      text={t.label}
                      x={0}
                      y={18}
                      textAnchor="middle"
                      fontSize={10.5}
                      fill="#334155"
                    />
                  )}
                </g>
              ))}

              {/* Ticks Y */}
              {ivLayout.yTicks.map((t, idx) => (
                <g key={`ty-${idx}`} transform={`translate(0, ${t.pos})`}>
                  <line
                    x2={t.isMinor ? -3 : -5}
                    stroke={t.isMinor ? '#94a3b8' : '#334155'}
                    strokeWidth={t.isMinor ? 0.9 : 1.1}
                  />
                  {t.label !== null && (
                    <SciText
                      text={t.label}
                      x={-9}
                      y={3.5}
                      textAnchor="end"
                      fontSize={10.5}
                      fill="#334155"
                    />
                  )}
                </g>
              ))}

              {/* Rótulos dos eixos */}
              <SciText
                text={`Tensão V (${ivLayout.iv.voltageUnit})${ivLayout.isLogLog ? ' — escala log' : ''}`}
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`Corrente I (${ivLayout.iv.currentUnit === 'uA' ? 'µA' : ivLayout.iv.currentUnit})${ivLayout.isLogLog ? ' — log' : ''}`}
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

          {/* ==================== MODO 2: ARRHENIUS ==================== */}
          {arrheniusLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3 3">
                  {arrheniusLayout.xScale.ticks(6).map((xt, idx) => {
                    const px = arrheniusLayout.xScale(xt);
                    return (
                      <line
                        key={`gx-${idx}`}
                        x1={px}
                        y1={0}
                        x2={px}
                        y2={plotHeight}
                      />
                    );
                  })}
                  {arrheniusLayout.yScale.ticks(6).map((yt, idx) => {
                    const py = arrheniusLayout.yScale(yt);
                    return (
                      <line
                        key={`gy-${idx}`}
                        x1={0}
                        y1={py}
                        x2={plotWidth}
                        y2={py}
                      />
                    );
                  })}
                </g>
              )}

              <g clipPath={`url(#${clipId})`}>
                {/* Reta ajustada */}
                {arrheniusLayout.ar.curvePoints.length >= 2 && (
                  <path
                    d={arrheniusLayout.ar.curvePoints
                      .map(
                        (cp, i) =>
                          `${i === 0 ? 'M' : 'L'} ${arrheniusLayout.xScale(cp.invTemp1000K).toFixed(2)} ${arrheniusLayout.yScale(cp.lnY).toFixed(2)}`,
                      )
                      .join(' ')}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.2}
                  />
                )}

                {/* Pontos experimentais */}
                {arrheniusLayout.ar.points.map((pt) => (
                  <circle
                    key={pt.index}
                    cx={arrheniusLayout.xScale(pt.invTemp1000K)}
                    cy={arrheniusLayout.yScale(pt.lnY)}
                    r={4.3}
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth={1.3}
                  />
                ))}
              </g>

              {/* Caixa resumo */}
              <g
                transform={`translate(${arrheniusLayout.summaryBox.x}, ${arrheniusLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={arrheniusLayout.summaryBox.width}
                  height={arrheniusLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {arrheniusLayout.summaryLines.map((line, i) => (
                  <SciText
                    key={i}
                    text={line}
                    x={10}
                    y={16 + i * 16}
                    fontSize={10.2}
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

              {arrheniusLayout.xScale.ticks(6).map((xt, idx) => {
                const px = arrheniusLayout.xScale(xt);
                return (
                  <g key={`tx-${idx}`} transform={`translate(${px}, ${plotHeight})`}>
                    <line y2={5} stroke="#334155" strokeWidth={1.1} />
                    <text
                      y={18}
                      textAnchor="middle"
                      fontSize={10.5}
                      fill="#334155"
                    >
                      {fmtTick(
                        xt,
                        arrheniusLayout.xDomain[1] - arrheniusLayout.xDomain[0],
                      )}
                    </text>
                  </g>
                );
              })}

              {arrheniusLayout.yScale.ticks(6).map((yt, idx) => {
                const py = arrheniusLayout.yScale(yt);
                return (
                  <g key={`ty-${idx}`} transform={`translate(0, ${py})`}>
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
                        arrheniusLayout.yDomain[1] - arrheniusLayout.yDomain[0],
                      )}
                    </text>
                  </g>
                );
              })}

              <SciText
                text="1000 / T (K^{-1})"
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={
                    arrheniusLayout.ar.arrheniusForm === 'sigma_T'
                      ? 'ln(σ · T)  [S·K/cm]'
                      : 'ln(σ)  [S/cm]'
                  }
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

          {/* ==================== MODO 3: HISTERESE M–H ==================== */}
          {hysteresisLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3 3">
                  {hysteresisLayout.xScale.ticks(6).map((xt, idx) => {
                    const px = hysteresisLayout.xScale(xt);
                    return (
                      <line
                        key={`gx-${idx}`}
                        x1={px}
                        y1={0}
                        x2={px}
                        y2={plotHeight}
                      />
                    );
                  })}
                  {hysteresisLayout.yScale.ticks(6).map((yt, idx) => {
                    const py = hysteresisLayout.yScale(yt);
                    return (
                      <line
                        key={`gy-${idx}`}
                        x1={0}
                        y1={py}
                        x2={plotWidth}
                        y2={py}
                      />
                    );
                  })}
                </g>
              )}

              <g clipPath={`url(#${clipId})`}>
                {/* Eixos centrais tracejados em H = 0 e M = 0 */}
                <line
                  x1={hysteresisLayout.xScale(0)}
                  y1={0}
                  x2={hysteresisLayout.xScale(0)}
                  y2={plotHeight}
                  stroke="#94a3b8"
                  strokeWidth={1.1}
                  strokeDasharray="5 3"
                />
                <line
                  x1={0}
                  y1={hysteresisLayout.yScale(0)}
                  x2={plotWidth}
                  y2={hysteresisLayout.yScale(0)}
                  stroke="#94a3b8"
                  strokeWidth={1.1}
                  strokeDasharray="5 3"
                />

                {/* Laço fechado sequencial (ou linha aberta se laço incompleto / curva virgem) */}
                {hysteresisLayout.hy.points.length >= 2 && (() => {
                  const isIncompleteLoop = result.warnings.some(
                    (w) => w.code === 'INCOMPLETE_HYSTERESIS_LOOP',
                  );
                  const basePath = hysteresisLayout.hy.points
                    .map(
                      (pt, i) =>
                        `${i === 0 ? 'M' : 'L'} ${hysteresisLayout.xScale(pt.field).toFixed(2)} ${hysteresisLayout.yScale(pt.magnetization).toFixed(2)}`,
                    )
                    .join(' ');
                  return (
                    <path
                      d={isIncompleteLoop ? basePath : `${basePath} Z`}
                      fill={isIncompleteLoop ? 'none' : color}
                      fillOpacity={isIncompleteLoop ? 0 : 0.08}
                      stroke={color}
                      strokeWidth={2.2}
                      strokeLinejoin="round"
                    />
                  );
                })()}

                {/* Marcadores de Remanência (+M_r, -M_r em H = 0) */}
                {hysteresisLayout.hy.mrPlus !== null && (
                  <circle
                    cx={hysteresisLayout.xScale(0)}
                    cy={hysteresisLayout.yScale(hysteresisLayout.hy.mrPlus)}
                    r={4.5}
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                )}
                {hysteresisLayout.hy.mrMinus !== null && (
                  <circle
                    cx={hysteresisLayout.xScale(0)}
                    cy={hysteresisLayout.yScale(hysteresisLayout.hy.mrMinus)}
                    r={4.5}
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                )}

                {/* Marcadores de Coercividade (+H_c, -H_c em M = 0) */}
                {hysteresisLayout.hy.hcPlus !== null && (
                  <circle
                    cx={hysteresisLayout.xScale(hysteresisLayout.hy.hcPlus)}
                    cy={hysteresisLayout.yScale(0)}
                    r={4.5}
                    fill="#d97706"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                )}
                {hysteresisLayout.hy.hcMinus !== null && (
                  <circle
                    cx={hysteresisLayout.xScale(hysteresisLayout.hy.hcMinus)}
                    cy={hysteresisLayout.yScale(0)}
                    r={4.5}
                    fill="#d97706"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                )}
              </g>

              {/* Smart Labels (M_r e H_c) */}
              {hysteresisLayout.smartLabels.map((lbl) => {
                const isMr = lbl.id.startsWith('mr-');
                const strokeCol = isMr ? '#10b981' : '#d97706';
                const textCol = isMr ? '#065f46' : '#92400e';
                return (
                  <g key={lbl.id}>
                    {lbl.leaderLine && (
                      <line
                        x1={lbl.leaderLine.x1}
                        y1={lbl.leaderLine.y1}
                        x2={lbl.leaderLine.x2}
                        y2={lbl.leaderLine.y2}
                        stroke={strokeCol}
                        strokeWidth={0.9}
                        strokeDasharray="2 2"
                      />
                    )}
                    <LabelPill
                      x={lbl.x}
                      y={lbl.y}
                      width={lbl.width}
                      height={lbl.height}
                      stroke={strokeCol}
                    />
                    <SciText
                      text={lbl.text}
                      x={lbl.textX}
                      y={lbl.textY}
                      textAnchor="middle"
                      fontSize={9.4}
                      fontWeight={600}
                      fill={textCol}
                    />
                  </g>
                );
              })}

              {/* Caixa resumo */}
              <g
                transform={`translate(${hysteresisLayout.summaryBox.x}, ${hysteresisLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={hysteresisLayout.summaryBox.width}
                  height={hysteresisLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {hysteresisLayout.summaryLines.map((line, i) => (
                  <SciText
                    key={i}
                    text={line}
                    x={10}
                    y={16 + i * 16}
                    fontSize={10.2}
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

              {hysteresisLayout.xScale.ticks(6).map((xt, idx) => {
                const px = hysteresisLayout.xScale(xt);
                return (
                  <g key={`tx-${idx}`} transform={`translate(${px}, ${plotHeight})`}>
                    <line y2={5} stroke="#334155" strokeWidth={1.1} />
                    <text
                      y={18}
                      textAnchor="middle"
                      fontSize={10.5}
                      fill="#334155"
                    >
                      {fmtTick(
                        xt,
                        hysteresisLayout.xDomain[1] - hysteresisLayout.xDomain[0],
                      )}
                    </text>
                  </g>
                );
              })}

              {hysteresisLayout.yScale.ticks(6).map((yt, idx) => {
                const py = hysteresisLayout.yScale(yt);
                return (
                  <g key={`ty-${idx}`} transform={`translate(0, ${py})`}>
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
                        hysteresisLayout.yDomain[1] - hysteresisLayout.yDomain[0],
                      )}
                    </text>
                  </g>
                );
              })}

              <SciText
                text={`Campo Magnético H (${hysteresisLayout.hy.fieldUnit})`}
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-56, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`${hysteresisLayout.hy.curveType === 'BH' ? 'Indução Magnética B' : 'Magnetização M'} (${hysteresisLayout.hy.magUnit})`}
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
