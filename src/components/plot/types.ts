export type CornerPosition =
  | 'bottom-right'
  | 'top-right'
  | 'top-left'
  | 'bottom-left';

export type LegendPosition = CornerPosition | 'hidden';

export type LineWidthOption = 1.5 | 2 | 2.5 | 3;

export interface AxisLimits {
  xMin: number | null;
  xMax: number | null;
  yMin: number | null;
  yMax: number | null;
}

export interface PublicationPlotConfig {
  axisLimits: AxisLimits;
  legendPosition: LegendPosition;
  insetPosition: CornerPosition;
  lineWidth: LineWidthOption;
  showGrid: boolean;
}

export const DEFAULT_PUBLICATION_PLOT_CONFIG: PublicationPlotConfig = {
  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
  legendPosition: 'bottom-right',
  insetPosition: 'bottom-right',
  lineWidth: 2,
  showGrid: true,
};
