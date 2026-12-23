import type { OccupancyGrid, PlotBounds } from './occupancyGrid';

export type LegendCorner =
  | 'top-right'
  | 'top-left'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-center'
  | 'bottom-center';

export interface FloatingBoxSize {
  width: number;
  height: number;
}

export interface PlaceFloatingBoxOptions {
  preferredOrder?: ReadonlyArray<LegendCorner>;
  margin?: number;
  paddingPx?: number;
  markOnGrid?: boolean;
  markWeight?: number;
  headroomThreshold?: number;
}

export interface PlacedFloatingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  corner: LegendCorner;
  collisionCost: number;
  needsHeadroom: boolean;
}

export const DEFAULT_LEGEND_ORDER: ReadonlyArray<LegendCorner> = [
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
  'top-center',
  'bottom-center',
];

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

function computeCornerPosition(
  corner: LegendCorner,
  boxSize: FloatingBoxSize,
  plotBounds: PlotBounds,
  margin: number,
): { x: number; y: number } {
  const maxX = Math.max(0, plotBounds.width - boxSize.width);
  const maxY = Math.max(0, plotBounds.height - boxSize.height);
  const innerMinX = Math.min(margin, maxX);
  const innerMaxX = Math.max(innerMinX, plotBounds.width - boxSize.width - margin);
  const innerMinY = Math.min(margin, maxY);
  const innerMaxY = Math.max(innerMinY, plotBounds.height - boxSize.height - margin);

  let rawX: number;
  let rawY: number;

  switch (corner) {
    case 'top-right':
      rawX = plotBounds.width - boxSize.width - margin;
      rawY = margin;
      break;
    case 'top-left':
      rawX = margin;
      rawY = margin;
      break;
    case 'bottom-right':
      rawX = plotBounds.width - boxSize.width - margin;
      rawY = plotBounds.height - boxSize.height - margin;
      break;
    case 'bottom-left':
      rawX = margin;
      rawY = plotBounds.height - boxSize.height - margin;
      break;
    case 'top-center':
      rawX = (plotBounds.width - boxSize.width) / 2;
      rawY = margin;
      break;
    case 'bottom-center':
      rawX = (plotBounds.width - boxSize.width) / 2;
      rawY = plotBounds.height - boxSize.height - margin;
      break;
  }

  return {
    x: clamp(rawX, innerMinX, innerMaxX),
    y: clamp(rawY, innerMinY, innerMaxY),
  };
}

/**
 * Evaluates candidate corners in priority order against the occupancy grid and
 * places a floating box (legend, R² summary, CIE inset, etc.) in the lowest-cost
 * position. Ties are broken by `preferredOrder`.
 */
export function placeFloatingBox(
  grid: OccupancyGrid,
  boxSize: FloatingBoxSize,
  plotBounds: PlotBounds,
  options?: PlaceFloatingBoxOptions,
): PlacedFloatingBox {
  const preferredOrder =
    options?.preferredOrder && options.preferredOrder.length > 0
      ? options.preferredOrder
      : DEFAULT_LEGEND_ORDER;
  const margin = options?.margin ?? 10;
  const paddingPx = options?.paddingPx ?? 3;
  const markOnGrid = options?.markOnGrid ?? true;
  const markWeight = options?.markWeight ?? 1000;
  const headroomThreshold = options?.headroomThreshold ?? 100;

  const width = Math.max(0, boxSize.width);
  const height = Math.max(0, boxSize.height);

  let best: PlacedFloatingBox | null = null;

  for (let i = 0; i < preferredOrder.length; i++) {
    const corner = preferredOrder[i];
    const pos = computeCornerPosition(corner, { width, height }, plotBounds, margin);
    const collisionCost = grid.queryRectCost(
      { x: pos.x, y: pos.y, width, height },
      paddingPx,
    );

    if (best === null || collisionCost < best.collisionCost) {
      best = {
        x: pos.x,
        y: pos.y,
        width,
        height,
        corner,
        collisionCost,
        needsHeadroom: collisionCost >= headroomThreshold,
      };
      if (collisionCost === 0) {
        break;
      }
    }
  }

  // Fallback safeguard (unreachable when preferredOrder is non-empty)
  const chosen: PlacedFloatingBox = best ?? {
    x: margin,
    y: margin,
    width,
    height,
    corner: 'top-right',
    collisionCost: 0,
    needsHeadroom: false,
  };

  if (markOnGrid && width > 0 && height > 0) {
    grid.markRect(
      { x: chosen.x, y: chosen.y, width: chosen.width, height: chosen.height },
      markWeight,
      paddingPx,
    );
  }

  return chosen;
}
