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
import type { MechTestsResult } from '../../modules/mechtests/index.ts';
import type { AxisLimits } from '../plot/types.ts';

export interface MechTestsPlotDisplayOptions {
  showGrid: boolean;
  showScatterBand: boolean;
  fatigueYScale: 'linear' | 'log';
  title: string;
  axisLimits: AxisLimits;
}

export const DEFAULT_MECHTESTS_PLOT_OPTIONS: MechTestsPlotDisplayOptions = {
  showGrid: true,
  showScatterBand: true,
  fatigueYScale: 'linear',
  title: '',
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
};

export interface MechTestsPlotSvgProps {
  result: MechTestsResult;
  color: string;
  options: MechTestsPlotDisplayOptions;
  onChangeOptions: (next: MechTestsPlotDisplayOptions) => void;
  activeSampleName?: string;
}

const SVG_WIDTH = 760;
const SVG_HEIGHT = 445;
const FONT_FAMILY = "'Inter', Arial, Helvetica, sans-serif";

function fmtTick(v: number, span: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (span < 0.25) return v.toFixed(3).replace('.', ',');
  if (span < 3) return v.toFixed(2).replace('.', ',');
  if (span < 30) return v.toFixed(1).replace('.', ',');
  return Math.round(v).toString();
}

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

export const MechTestsPlotSvg = forwardRef<
  SVGSVGElement,
  MechTestsPlotSvgProps
>(function MechTestsPlotSvg(
  { result, color, options, onChangeOptions, activeSampleName = 'mechtests' },
  forwardedRef,
) {
  const internalRef = useRef<SVGSVGElement>(null);
  useImperativeHandle(forwardedRef, () => internalRef.current!, []);
  const clipId = `mechtests-clip-${useId().replace(/:/g, '')}`;

  const [dragStartX, setDragStartX] = useState<number | null>(null);
  const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);

  const effectiveTitle = options.title.trim();
  const hasTitle = effectiveTitle.length > 0;
  const margin = {
    top: hasTitle ? 44 : 24,
    right: 28,
    bottom: 56,
    left: 76,
  };
  const plotWidth = SVG_WIDTH - margin.left - margin.right;
  const plotHeight = SVG_HEIGHT - margin.top - margin.bottom;

  // ==========================================================================
  // Layout Modo 1: Fadiga S-N (X = log10(N), Y = S linear ou log)
  // ==========================================================================
  const fatigueLayout = useMemo(() => {
    if (result.mode !== 'fatigue_sn' || !result.fatigueSN?.valid) return null;
    const sn = result.fatigueSN;

    const allLogN: number[] = [];
    const allS: number[] = [];
    for (const pt of sn.points) {
      allLogN.push(pt.log10Cycles);
      allS.push(pt.stress);
    }
    for (const cp of sn.curvePoints) {
      allLogN.push(cp.log10MedianCycles);
      if (options.showScatterBand) {
        allLogN.push(cp.log10LowerCycles, cp.log10UpperCycles);
      }
      allS.push(cp.stress);
    }

    const rawLogMin = Math.floor(Math.min(...allLogN));
    const rawLogMax = Math.ceil(Math.max(...allLogN) + 0.25);
    const baseXMin = Math.min(rawLogMin, 3);
    const baseXMax = Math.max(rawLogMax, baseXMin + 1);

    const sMinRaw = Math.min(...allS);
    const sMaxRaw = Math.max(...allS);
    const sSpan = Math.max(sMaxRaw - sMinRaw, 10);
    const baseYMin =
      options.fatigueYScale === 'log'
        ? Math.max(sMinRaw * 0.85, 1)
        : Math.max(0, sMinRaw - sSpan * 0.14);
    const baseYMax =
      options.fatigueYScale === 'log'
        ? sMaxRaw * 1.15
        : sMaxRaw + sSpan * 0.14;

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : [baseXMin, baseXMax];

    const yDomainBase: [number, number] =
      options.axisLimits.yMin !== null &&
      options.axisLimits.yMax !== null &&
      options.axisLimits.yMax > options.axisLimits.yMin
        ? [options.axisLimits.yMin, options.axisLimits.yMax]
        : [baseYMin, baseYMax];

    const summaryLines: string[] = [
      `S = ${fmtPt(sn.basquinCoeffC, 1)} · N^{${fmtPt(sn.basquinExponentB, 4)}}`,
      `R^2 = ${fmtPt(sn.r2, 4)}   |   s_{log N} = ${fmtPt(sn.residualStdLogN, 3)}`,
    ];
    if (sn.fatigueStrength1e6 !== null) {
      summaryLines.push(
        `S(10^6) = ${fmtPt(sn.fatigueStrength1e6, 1)} ${sn.stressUnit}`,
      );
    }
    if (sn.fatigueStrength1e7 !== null) {
      summaryLines.push(
        `S(10^7) = ${fmtPt(sn.fatigueStrength1e7, 1)} ${sn.stressUnit}`,
      );
    }

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
      const yScale =
        options.fatigueYScale === 'log'
          ? scaleLog()
              .domain([Math.max(yDomain[0], 1e-3), Math.max(yDomain[1], 1e-2)])
              .range([plotHeight, 0])
          : scaleLinear().domain(yDomain).range([plotHeight, 0]);

      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const medianPts: GridPoint[] = sn.curvePoints.map((cp) => ({
        x: xScale(cp.log10MedianCycles),
        y: yScale(cp.stress),
      }));
      grid.markPolyline(medianPts, 1, 6);

      for (const pt of sn.points) {
        const px = xScale(pt.log10Cycles);
        const py = yScale(pt.stress);
        grid.markPoint(px, py, pt.isRunout ? 14 : 8);
      }

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.2)),
      );
      const boxW = Math.min(255, Math.max(175, maxW + 24));
      const boxH = summaryLines.length * 16 + 14;
      const preferredOrder: LegendCorner[] = [
        'top-right',
        'bottom-left',
        'top-left',
        'bottom-right',
      ];
      const summaryBox = placeFloatingBox(
        grid,
        { width: boxW, height: boxH },
        bounds,
        { preferredOrder, margin: 10 },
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
            options.fatigueYScale === 'log'
              ? yDomainBase[1] * 1.25
              : yDomainBase[1] + (yDomainBase[1] - yDomainBase[0]) * 0.24,
          ])
        : pass1;

    // Ticks inteiros de potência de 10 no eixo X
    const xTickStart = Math.ceil(xDomain[0]);
    const xTickEnd = Math.floor(xDomain[1]);
    const xTicks: number[] = [];
    for (let exp = xTickStart; exp <= xTickEnd; exp++) {
      xTicks.push(exp);
    }

    return {
      ...finalPass,
      sn,
      xTicks,
    };
  }, [
    result,
    options.fatigueYScale,
    options.showScatterBand,
    options.axisLimits,
    plotWidth,
    plotHeight,
  ]);

  // ==========================================================================
  // Layout Modo 2: Charpy DBTT (X = Temperatura, Y = Energia)
  // ==========================================================================
  const charpyLayout = useMemo(() => {
    if (result.mode !== 'charpy_dbtt' || !result.charpyDbtt?.valid) return null;
    const ch = result.charpyDbtt;
    const tU = ch.tempUnit === 'C' ? '°C' : 'K';
    const eU = ch.energyUnit === 'J' ? 'J' : 'ft·lbf';

    const xs = ch.points.map((p) => p.temp);
    const ys = [...ch.points.map((p) => p.energy), ch.lse, ch.use];
    const xMinRaw = Math.min(...xs);
    const xMaxRaw = Math.max(...xs);
    const xPad = Math.max((xMaxRaw - xMinRaw) * 0.06, 5);

    const yMinRaw = Math.min(0, ...ys);
    const yMaxRaw = Math.max(...ys);
    const ySpan = Math.max(yMaxRaw - yMinRaw, 10);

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
        : [Math.max(0, yMinRaw - ySpan * 0.05), yMaxRaw + ySpan * 0.14];

    const summaryLines: string[] = [
      `DBTT (T_{0}) = ${fmtPt(ch.dbttMid, 2)} ± ${fmtPt(ch.paramT0StdErr, 2)} ${tU}`,
      `USE = ${fmtPt(ch.use, 1)} ${eU}   |   LSE = ${fmtPt(ch.lse, 1)} ${eU}`,
      `R^2 = ${fmtPt(ch.r2, 4)}   |   C = ${fmtPt(ch.paramC, 1)} ${tU}`,
    ];

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
      const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);
      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const curvePts: GridPoint[] = ch.curvePoints.map((cp) => ({
        x: xScale(cp.temp),
        y: yScale(cp.energy),
      }));
      grid.markPolyline(curvePts, 1, 6);

      for (const pt of ch.points) {
        grid.markPoint(xScale(pt.temp), yScale(pt.energy), 8);
      }

      const maxW = Math.max(
        ...summaryLines.map((l) => estimateLabelWidth(l, 10.2)),
      );
      const boxW = Math.min(270, Math.max(185, maxW + 24));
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

      // Rótulos inteligentes para DBTT e critérios de energia (T_27J, T_41J)
      const labelInputs: SmartLabelInput[] = [];
      const dbttX = xScale(ch.dbttMid);
      const dbttY = yScale(ch.paramA);
      if (dbttX >= 0 && dbttX <= plotWidth) {
        const txt = `T_{0} = ${fmtPt(ch.dbttMid, 1)} ${tU}`;
        labelInputs.push({
          id: 'dbtt-mid',
          text: txt,
          anchorX: dbttX,
          anchorY: dbttY,
          preferredSide: 'right',
          priority: 10,
          width: estimateLabelWidth(txt, 9.8) + 12,
          height: 19,
        });
      }

      for (const crit of ch.criteriaTemperatures) {
        if (crit.temperature === null) continue;
        const cx = xScale(crit.temperature);
        const cy = yScale(crit.energyInSelectedUnit);
        if (cx < 0 || cx > plotWidth) continue;
        const txt = `T_{${crit.energyJ}J} = ${fmtPt(crit.temperature, 1)} ${tU}`;
        labelInputs.push({
          id: `crit-${crit.energyJ}`,
          text: txt,
          anchorX: cx,
          anchorY: cy,
          preferredSide: 'left',
          priority: 8,
          width: estimateLabelWidth(txt, 9.5) + 12,
          height: 18,
        });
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
      ch,
      tU,
      eU,
    };
  }, [result, options.axisLimits, plotWidth, plotHeight]);

  // ==========================================================================
  // Layout Modo 3: Perfil de Dureza (X = Distância, Y = Dureza)
  // ==========================================================================
  const hardnessLayout = useMemo(() => {
    if (result.mode !== 'hardness_profile' || !result.hardnessProfile?.valid) {
      return null;
    }
    const hp = result.hardnessProfile;
    const dU = hp.distanceUnit === 'um' ? 'µm' : 'mm';

    const xs = hp.points.map((p) => p.distance);
    const ys = [...hp.points.map((p) => p.hardness), hp.thresholdHardness];
    const xMinRaw = Math.min(0, ...xs);
    const xMaxRaw = Math.max(...xs);
    const xSpan = Math.max(xMaxRaw - xMinRaw, 0.1);

    const yMinRaw = Math.min(...ys);
    const yMaxRaw = Math.max(...ys);
    const ySpan = Math.max(yMaxRaw - yMinRaw, 20);

    const xDomain: [number, number] =
      options.axisLimits.xMin !== null &&
      options.axisLimits.xMax !== null &&
      options.axisLimits.xMax > options.axisLimits.xMin
        ? [options.axisLimits.xMin, options.axisLimits.xMax]
        : [Math.max(0, xMinRaw), xMaxRaw + xSpan * 0.06];

    const yDomainBase: [number, number] =
      options.axisLimits.yMin !== null &&
      options.axisLimits.yMax !== null &&
      options.axisLimits.yMax > options.axisLimits.yMin
        ? [options.axisLimits.yMin, options.axisLimits.yMax]
        : [Math.max(0, yMinRaw - ySpan * 0.12), yMaxRaw + ySpan * 0.12];

    const summaryLines: string[] = [
      hp.caseDepth !== null
        ? `CHD_{${fmtPt(hp.thresholdHardness, 0)}} = ${fmtPt(hp.caseDepth, 4)} ${dU}`
        : `Limite ${fmtPt(hp.thresholdHardness, 0)} ${hp.scale}: não cruzado`,
      `Superfície: ${fmtPt(hp.surfaceHardness, 1)} ${hp.scale}   |   Núcleo: ${fmtPt(hp.coreHardness, 1)} ${hp.scale}`,
      `Média: ${fmtPt(hp.mean, 1)} ± ${fmtPt(hp.std, 1)} ${hp.scale}`,
    ];

    const computePass = (yDomain: [number, number]) => {
      const xScale = scaleLinear().domain(xDomain).range([0, plotWidth]);
      const yScale = scaleLinear().domain(yDomain).range([plotHeight, 0]);
      const grid = createOccupancyGrid(plotWidth, plotHeight);
      const bounds = { width: plotWidth, height: plotHeight };

      const linePts: GridPoint[] = hp.groupedProfile.map((g) => ({
        x: xScale(g.distance),
        y: yScale(g.mean),
      }));
      grid.markPolyline(linePts, 1, 6);

      for (const pt of hp.points) {
        grid.markPoint(xScale(pt.distance), yScale(pt.hardness), 7);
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

      const labelInputs: SmartLabelInput[] = [];
      if (hp.caseDepth !== null) {
        const cx = xScale(hp.caseDepth);
        const cy = yScale(hp.thresholdHardness);
        if (cx >= 0 && cx <= plotWidth) {
          const txt = `CHD = ${fmtPt(hp.caseDepth, 3)} ${dU}`;
          labelInputs.push({
            id: 'chd-cross',
            text: txt,
            anchorX: cx,
            anchorY: cy,
            preferredSide: 'right',
            priority: 10,
            width: estimateLabelWidth(txt, 10) + 14,
            height: 20,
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
      hp,
      dU,
    };
  }, [result, options.axisLimits, plotWidth, plotHeight]);

  const activeXScale =
    fatigueLayout?.xScale ??
    charpyLayout?.xScale ??
    hardnessLayout?.xScale ??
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
    const base = sanitizeFileNameBase(activeSampleName, 'mechtests');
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
      const base = sanitizeFileNameBase(activeSampleName, 'mechtests');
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
          {result.mode === 'fatigue_sn' && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={options.showScatterBand}
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    showScatterBand: e.target.checked,
                  })
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              Banda de dispersão
            </label>
          )}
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
          aria-label={`Gráfico de Ensaios Mecânicos Complementares — ${result.mode}`}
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

          {/* ==================== MODO 1: FADIGA S-N ==================== */}
          {fatigueLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {/* Grade */}
              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3 3">
                  {fatigueLayout.xTicks.map((exp) => {
                    const px = fatigueLayout.xScale(exp);
                    return (
                      <line
                        key={`gx-${exp}`}
                        x1={px}
                        y1={0}
                        x2={px}
                        y2={plotHeight}
                      />
                    );
                  })}
                  {fatigueLayout.yScale.ticks(6).map((yt, idx) => {
                    const py = fatigueLayout.yScale(yt);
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

              {/* Área clipada */}
              <g clipPath={`url(#${clipId})`}>
                {/* Banda de dispersão */}
                {options.showScatterBand &&
                  fatigueLayout.sn.curvePoints.length >= 2 && (
                    <path
                      d={
                        fatigueLayout.sn.curvePoints
                          .map(
                            (cp, i) =>
                              `${i === 0 ? 'M' : 'L'} ${fatigueLayout.xScale(cp.log10LowerCycles).toFixed(2)} ${fatigueLayout.yScale(cp.stress).toFixed(2)}`,
                          )
                          .join(' ') +
                        ' ' +
                        [...fatigueLayout.sn.curvePoints]
                          .reverse()
                          .map(
                            (cp) =>
                              `L ${fatigueLayout.xScale(cp.log10UpperCycles).toFixed(2)} ${fatigueLayout.yScale(cp.stress).toFixed(2)}`,
                          )
                          .join(' ') +
                        ' Z'
                      }
                      fill={color}
                      fillOpacity={0.14}
                      stroke="none"
                    />
                  )}

                {/* Curva mediana (50% sobrevivência) */}
                {fatigueLayout.sn.curvePoints.length >= 2 && (
                  <path
                    d={fatigueLayout.sn.curvePoints
                      .map(
                        (cp, i) =>
                          `${i === 0 ? 'M' : 'L'} ${fatigueLayout.xScale(cp.log10MedianCycles).toFixed(2)} ${fatigueLayout.yScale(cp.stress).toFixed(2)}`,
                      )
                      .join(' ')}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.2}
                  />
                )}

                {/* Pontos experimentais: falhas preenchidas e run-outs vazados com seta → */}
                {fatigueLayout.sn.points.map((pt) => {
                  const px = fatigueLayout.xScale(pt.log10Cycles);
                  const py = fatigueLayout.yScale(pt.stress);
                  if (pt.isRunout) {
                    return (
                      <g key={`ro-${pt.index}`}>
                        <line
                          x1={px + 4.5}
                          y1={py}
                          x2={px + 20}
                          y2={py}
                          stroke={color}
                          strokeWidth={1.6}
                        />
                        <polygon
                          points={`${px + 20},${py} ${px + 14.5},${py - 3.2} ${px + 14.5},${py + 3.2}`}
                          fill={color}
                        />
                        <circle
                          cx={px}
                          cy={py}
                          r={4.2}
                          fill="#ffffff"
                          stroke={color}
                          strokeWidth={1.8}
                        />
                      </g>
                    );
                  }
                  return (
                    <circle
                      key={`fail-${pt.index}`}
                      cx={px}
                      cy={py}
                      r={4.2}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth={1.1}
                    />
                  );
                })}
              </g>

              {/* Caixa resumo via placeFloatingBox */}
              <g
                transform={`translate(${fatigueLayout.summaryBox.x}, ${fatigueLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={fatigueLayout.summaryBox.width}
                  height={fatigueLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {fatigueLayout.summaryLines.map((line, idx) => (
                  <SciText
                    key={idx}
                    text={line}
                    x={10}
                    y={18 + idx * 16}
                    fontSize={10.2}
                    fontWeight={idx === 0 ? 600 : 500}
                    fill="#0f172a"
                  />
                ))}
              </g>

              {/* Eixos e ticks */}
              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {fatigueLayout.xTicks.map((exp) => {
                const px = fatigueLayout.xScale(exp);
                return (
                  <g key={`tx-${exp}`} transform={`translate(${px}, ${plotHeight})`}>
                    <line y1={0} y2={5} stroke="#334155" strokeWidth={1} />
                    <SciText
                      text={`10^${exp}`}
                      x={0}
                      y={19}
                      textAnchor="middle"
                      fontSize={11}
                      fill="#334155"
                    />
                  </g>
                );
              })}

              {fatigueLayout.yScale.ticks(6).map((yt, idx) => {
                const py = fatigueLayout.yScale(yt);
                const ySpan =
                  fatigueLayout.yDomain[1] - fatigueLayout.yDomain[0];
                return (
                  <g key={`ty-${idx}`} transform={`translate(0, ${py})`}>
                    <line x1={-5} x2={0} stroke="#334155" strokeWidth={1} />
                    <text
                      x={-9}
                      y={4}
                      textAnchor="end"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtTick(yt, ySpan)}
                    </text>
                  </g>
                );
              })}

              {/* Títulos dos eixos */}
              <SciText
                text="Número de ciclos até a falha, N (escala log)"
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-54, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`Tensão ${fatigueLayout.sn.stressType === 'Sa' ? 'S_{a}' : fatigueLayout.sn.stressType === 'Smax' ? 'S_{max}' : 'ΔS'} (${fatigueLayout.sn.stressUnit})`}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>
            </g>
          )}

          {/* ==================== MODO 2: CHARPY DBTT ==================== */}
          {charpyLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {/* Grade */}
              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3 3">
                  {charpyLayout.xScale.ticks(7).map((xt, idx) => {
                    const px = charpyLayout.xScale(xt);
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
                  {charpyLayout.yScale.ticks(6).map((yt, idx) => {
                    const py = charpyLayout.yScale(yt);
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
                {/* Linhas tracejadas LSE e USE */}
                <line
                  x1={0}
                  y1={charpyLayout.yScale(charpyLayout.ch.lse)}
                  x2={plotWidth}
                  y2={charpyLayout.yScale(charpyLayout.ch.lse)}
                  stroke="#94a3b8"
                  strokeWidth={1.1}
                  strokeDasharray="4 4"
                />
                <line
                  x1={0}
                  y1={charpyLayout.yScale(charpyLayout.ch.use)}
                  x2={plotWidth}
                  y2={charpyLayout.yScale(charpyLayout.ch.use)}
                  stroke="#94a3b8"
                  strokeWidth={1.1}
                  strokeDasharray="4 4"
                />

                {/* Linha vertical DBTT (T0) */}
                <line
                  x1={charpyLayout.xScale(charpyLayout.ch.dbttMid)}
                  y1={0}
                  x2={charpyLayout.xScale(charpyLayout.ch.dbttMid)}
                  y2={plotHeight}
                  stroke="#dc2626"
                  strokeWidth={1.2}
                  strokeDasharray="5 4"
                />

                {/* Curva sigmoidal ajustada */}
                <path
                  d={charpyLayout.ch.curvePoints
                    .map(
                      (cp, i) =>
                        `${i === 0 ? 'M' : 'L'} ${charpyLayout.xScale(cp.temp).toFixed(2)} ${charpyLayout.yScale(cp.energy).toFixed(2)}`,
                    )
                    .join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.2}
                />

                {/* Pontos experimentais */}
                {charpyLayout.ch.points.map((pt) => (
                  <circle
                    key={`ch-${pt.index}`}
                    cx={charpyLayout.xScale(pt.temp)}
                    cy={charpyLayout.yScale(pt.energy)}
                    r={4.2}
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth={1.1}
                  />
                ))}

                {/* Marcadores dos critérios de energia (T_27J, T_41J) */}
                {charpyLayout.ch.criteriaTemperatures.map((crit) => {
                  if (crit.temperature === null) return null;
                  const cx = charpyLayout.xScale(crit.temperature);
                  const cy = charpyLayout.yScale(crit.energyInSelectedUnit);
                  return (
                    <circle
                      key={`crit-pt-${crit.energyJ}`}
                      cx={cx}
                      cy={cy}
                      r={4.8}
                      fill="#f59e0b"
                      stroke="#ffffff"
                      strokeWidth={1.4}
                    />
                  );
                })}

                {/* Rótulos inteligentes via placeSmartLabels + LabelPill */}
                {charpyLayout.smartLabels.map((lbl) => {
                  const isDbtt = lbl.id === 'dbtt-mid';
                  const strokeCol = isDbtt ? '#dc2626' : '#d97706';
                  const textCol = isDbtt ? '#b91c1c' : '#92400e';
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
                        fontSize={9.6}
                        fontWeight={600}
                        fill={textCol}
                      />
                    </g>
                  );
                })}
              </g>

              {/* Caixa resumo */}
              <g
                transform={`translate(${charpyLayout.summaryBox.x}, ${charpyLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={charpyLayout.summaryBox.width}
                  height={charpyLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {charpyLayout.summaryLines.map((line, idx) => (
                  <SciText
                    key={idx}
                    text={line}
                    x={10}
                    y={18 + idx * 16}
                    fontSize={10.2}
                    fontWeight={idx === 0 ? 600 : 500}
                    fill="#0f172a"
                  />
                ))}
              </g>

              {/* Moldura e ticks */}
              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {charpyLayout.xScale.ticks(7).map((xt, idx) => {
                const px = charpyLayout.xScale(xt);
                const xSpan = charpyLayout.xDomain[1] - charpyLayout.xDomain[0];
                return (
                  <g
                    key={`tx-${idx}`}
                    transform={`translate(${px}, ${plotHeight})`}
                  >
                    <line y1={0} y2={5} stroke="#334155" strokeWidth={1} />
                    <text
                      x={0}
                      y={19}
                      textAnchor="middle"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtTick(xt, xSpan)}
                    </text>
                  </g>
                );
              })}

              {charpyLayout.yScale.ticks(6).map((yt, idx) => {
                const py = charpyLayout.yScale(yt);
                const ySpan = charpyLayout.yDomain[1] - charpyLayout.yDomain[0];
                return (
                  <g key={`ty-${idx}`} transform={`translate(0, ${py})`}>
                    <line x1={-5} x2={0} stroke="#334155" strokeWidth={1} />
                    <text
                      x={-9}
                      y={4}
                      textAnchor="end"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtTick(yt, ySpan)}
                    </text>
                  </g>
                );
              })}

              <SciText
                text={`Temperatura (${charpyLayout.tU})`}
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-54, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`Energia Absorvida Charpy (${charpyLayout.eU})`}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>
            </g>
          )}

          {/* ==================== MODO 3: PERFIL DE DUREZA ==================== */}
          {hardnessLayout && (
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {options.showGrid && (
                <g stroke="#e2e8f0" strokeWidth={0.8} strokeDasharray="3 3">
                  {hardnessLayout.xScale.ticks(7).map((xt, idx) => {
                    const px = hardnessLayout.xScale(xt);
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
                  {hardnessLayout.yScale.ticks(6).map((yt, idx) => {
                    const py = hardnessLayout.yScale(yt);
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
                {/* Linha horizontal tracejada na dureza-limite */}
                <line
                  x1={0}
                  y1={hardnessLayout.yScale(hardnessLayout.hp.thresholdHardness)}
                  x2={plotWidth}
                  y2={hardnessLayout.yScale(hardnessLayout.hp.thresholdHardness)}
                  stroke="#dc2626"
                  strokeWidth={1.3}
                  strokeDasharray="5 4"
                />

                {/* Linha vertical tracejada em x = CHD */}
                {hardnessLayout.hp.caseDepth !== null && (
                  <line
                    x1={hardnessLayout.xScale(hardnessLayout.hp.caseDepth)}
                    y1={hardnessLayout.yScale(
                      hardnessLayout.hp.thresholdHardness,
                    )}
                    x2={hardnessLayout.xScale(hardnessLayout.hp.caseDepth)}
                    y2={plotHeight}
                    stroke="#dc2626"
                    strokeWidth={1.3}
                    strokeDasharray="5 4"
                  />
                )}

                {/* Curva ligando médias por posição */}
                <path
                  d={hardnessLayout.hp.groupedProfile
                    .map(
                      (g, i) =>
                        `${i === 0 ? 'M' : 'L'} ${hardnessLayout.xScale(g.distance).toFixed(2)} ${hardnessLayout.yScale(g.mean).toFixed(2)}`,
                    )
                    .join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.2}
                />

                {/* Barras de erro ±s quando há réplicas */}
                {hardnessLayout.hp.hasReplicates &&
                  hardnessLayout.hp.groupedProfile.map((g, idx) => {
                    if (g.count < 2 || g.std <= 0) return null;
                    const px = hardnessLayout.xScale(g.distance);
                    const yTop = hardnessLayout.yScale(g.mean + g.std);
                    const yBot = hardnessLayout.yScale(g.mean - g.std);
                    return (
                      <g key={`err-${idx}`} stroke={color} strokeWidth={1.2}>
                        <line x1={px} y1={yTop} x2={px} y2={yBot} />
                        <line x1={px - 4} y1={yTop} x2={px + 4} y2={yTop} />
                        <line x1={px - 4} y1={yBot} x2={px + 4} y2={yBot} />
                      </g>
                    );
                  })}

                {/* Pontos individuais */}
                {hardnessLayout.hp.points.map((pt) => (
                  <circle
                    key={`hp-${pt.index}`}
                    cx={hardnessLayout.xScale(pt.distance)}
                    cy={hardnessLayout.yScale(pt.hardness)}
                    r={4}
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth={1.1}
                  />
                ))}

                {/* Marcador destacado no cruzamento CHD */}
                {hardnessLayout.hp.caseDepth !== null && (
                  <circle
                    cx={hardnessLayout.xScale(hardnessLayout.hp.caseDepth)}
                    cy={hardnessLayout.yScale(
                      hardnessLayout.hp.thresholdHardness,
                    )}
                    r={5.5}
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth={1.6}
                  />
                )}

                {/* Rótulo CHD */}
                {hardnessLayout.smartLabels.map((lbl) => (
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
                      fill="#b91c1c"
                    />
                  </g>
                ))}
              </g>

              {/* Caixa resumo */}
              <g
                transform={`translate(${hardnessLayout.summaryBox.x}, ${hardnessLayout.summaryBox.y})`}
              >
                <rect
                  x={0}
                  y={0}
                  width={hardnessLayout.summaryBox.width}
                  height={hardnessLayout.summaryBox.height}
                  rx={5}
                  fill="#ffffff"
                  fillOpacity={0.94}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                />
                {hardnessLayout.summaryLines.map((line, idx) => (
                  <SciText
                    key={idx}
                    text={line}
                    x={10}
                    y={18 + idx * 16}
                    fontSize={10.2}
                    fontWeight={idx === 0 ? 600 : 500}
                    fill="#0f172a"
                  />
                ))}
              </g>

              {/* Moldura e ticks */}
              <rect
                x={0}
                y={0}
                width={plotWidth}
                height={plotHeight}
                fill="none"
                stroke="#334155"
                strokeWidth={1.2}
              />

              {hardnessLayout.xScale.ticks(7).map((xt, idx) => {
                const px = hardnessLayout.xScale(xt);
                const xSpan =
                  hardnessLayout.xDomain[1] - hardnessLayout.xDomain[0];
                return (
                  <g
                    key={`tx-${idx}`}
                    transform={`translate(${px}, ${plotHeight})`}
                  >
                    <line y1={0} y2={5} stroke="#334155" strokeWidth={1} />
                    <text
                      x={0}
                      y={19}
                      textAnchor="middle"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtTick(xt, xSpan)}
                    </text>
                  </g>
                );
              })}

              {hardnessLayout.yScale.ticks(6).map((yt, idx) => {
                const py = hardnessLayout.yScale(yt);
                const ySpan =
                  hardnessLayout.yDomain[1] - hardnessLayout.yDomain[0];
                return (
                  <g key={`ty-${idx}`} transform={`translate(0, ${py})`}>
                    <line x1={-5} x2={0} stroke="#334155" strokeWidth={1} />
                    <text
                      x={-9}
                      y={4}
                      textAnchor="end"
                      fontSize={11}
                      fill="#334155"
                    >
                      {fmtTick(yt, ySpan)}
                    </text>
                  </g>
                );
              })}

              <SciText
                text={`Distância a partir da superfície (${hardnessLayout.dU})`}
                x={plotWidth / 2}
                y={plotHeight + 42}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="#0f172a"
              />
              <g transform={`translate(-54, ${plotHeight / 2}) rotate(-90)`}>
                <SciText
                  text={`Dureza (${hardnessLayout.hp.scale})`}
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={600}
                  fill="#0f172a"
                />
              </g>
            </g>
          )}

          {/* Retângulo de seleção de zoom horizontal */}
          {activeXScale &&
            dragStartX !== null &&
            dragCurrentX !== null &&
            Math.abs(dragCurrentX - dragStartX) > 4 && (
              <rect
                x={margin.left + Math.min(dragStartX, dragCurrentX)}
                y={margin.top}
                width={Math.abs(dragCurrentX - dragStartX)}
                height={plotHeight}
                fill="#2563eb"
                fillOpacity={0.14}
                stroke="#2563eb"
                strokeWidth={1}
                pointerEvents="none"
              />
            )}

          {/* Camada interativa de zoom horizontal */}
          {activeXScale && (
            <rect
              x={margin.left}
              y={margin.top}
              width={plotWidth}
              height={plotHeight}
              fill="transparent"
              style={{ cursor: 'crosshair' }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            />
          )}
        </svg>
      </div>
    </div>
  );
});
