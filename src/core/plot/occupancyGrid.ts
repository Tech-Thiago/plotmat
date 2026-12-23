export interface GridPoint {
  x: number;
  y: number;
}

export interface GridRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlotBounds {
  width: number;
  height: number;
}

export interface OccupancyGrid {
  readonly width: number;
  readonly height: number;
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  markPolyline(
    points: ReadonlyArray<GridPoint>,
    weight?: number,
    radiusPx?: number,
  ): void;
  markPoint(
    x: number,
    y: number,
    radiusPx?: number,
    weight?: number,
  ): void;
  markRect(
    rect: GridRect,
    weight?: number,
    paddingPx?: number,
  ): void;
  queryRectCost(
    rect: GridRect,
    paddingPx?: number,
  ): number;
  querySegmentCost(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    ignoreStartRadiusPx?: number,
  ): number;
  clear(): void;
}

/**
 * Creates a fast 2D occupancy grid covering (0..width, 0..height) backed by a
 * flat Float32Array. Cell values store the maximum penalty weight recorded at
 * each cell, keeping polyline rasterization invariant to sampling density.
 */
export function createOccupancyGrid(
  width: number,
  height: number,
  cellSize = 4,
): OccupancyGrid {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 1;
  const safeCellSize = Number.isFinite(cellSize) && cellSize > 0 ? cellSize : 4;

  const cols = Math.max(1, Math.ceil(safeWidth / safeCellSize));
  const rows = Math.max(1, Math.ceil(safeHeight / safeCellSize));
  const cells = new Float32Array(cols * rows);

  const stampDisk = (cx: number, cy: number, radiusPx: number, weight: number): void => {
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || weight <= 0) return;

    const r = Math.max(0, radiusPx);
    if (
      cx + r < 0 ||
      cx - r > safeWidth ||
      cy + r < 0 ||
      cy - r > safeHeight
    ) {
      return;
    }

    const minCol = Math.max(0, Math.floor((cx - r) / safeCellSize));
    const maxCol = Math.min(cols - 1, Math.floor((cx + r) / safeCellSize));
    const minRow = Math.max(0, Math.floor((cy - r) / safeCellSize));
    const maxRow = Math.min(rows - 1, Math.floor((cy + r) / safeCellSize));

    // Include cell-half margin so thin radii always touch the containing cell.
    const effectiveRadius = r + safeCellSize * 0.5;
    const rSq = effectiveRadius * effectiveRadius;

    for (let row = minRow; row <= maxRow; row++) {
      const cellCenterY = (row + 0.5) * safeCellSize;
      const dy = cellCenterY - cy;
      const dySq = dy * dy;
      const rowOffset = row * cols;

      for (let col = minCol; col <= maxCol; col++) {
        const cellCenterX = (col + 0.5) * safeCellSize;
        const dx = cellCenterX - cx;
        if (dx * dx + dySq <= rSq) {
          const idx = rowOffset + col;
          if (weight > cells[idx]) {
            cells[idx] = weight;
          }
        }
      }
    }
  };

  const markPoint = (
    x: number,
    y: number,
    radiusPx = 5,
    weight = 120,
  ): void => {
    stampDisk(x, y, radiusPx, weight);
  };

  const markPolyline = (
    points: ReadonlyArray<GridPoint>,
    weight = 100,
    radiusPx = 3,
  ): void => {
    if (!points || points.length === 0 || weight <= 0) return;

    const r = Math.max(0, radiusPx);
    const step = Math.max(0.5, safeCellSize / 2);
    let prev: GridPoint | null = null;
    let prevConnected = false;

    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
        if (prev && !prevConnected) {
          stampDisk(prev.x, prev.y, r, weight);
        }
        prev = null;
        prevConnected = false;
        continue;
      }

      if (prev) {
        const x0 = prev.x;
        const y0 = prev.y;
        const x1 = pt.x;
        const y1 = pt.y;

        // Quick bounding-box rejection against plot area expanded by radius
        const segMinX = Math.min(x0, x1);
        const segMaxX = Math.max(x0, x1);
        const segMinY = Math.min(y0, y1);
        const segMaxY = Math.max(y0, y1);

        if (
          segMaxX >= -r &&
          segMinX <= safeWidth + r &&
          segMaxY >= -r &&
          segMinY <= safeHeight + r
        ) {
          const dx = x1 - x0;
          const dy = y1 - y0;
          const dist = Math.hypot(dx, dy);
          const steps = Math.max(1, Math.ceil(dist / step));

          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const sx = x0 + dx * t;
            const sy = y0 + dy * t;
            if (
              sx + r >= 0 &&
              sx - r <= safeWidth &&
              sy + r >= 0 &&
              sy - r <= safeHeight
            ) {
              stampDisk(sx, sy, r, weight);
            }
          }
        }
        prevConnected = true;
      } else {
        prevConnected = false;
      }

      prev = pt;
    }

    if (prev && !prevConnected) {
      stampDisk(prev.x, prev.y, r, weight);
    }
  };

  const markRect = (
    rect: GridRect,
    weight = 1000,
    paddingPx = 3,
  ): void => {
    if (
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0 ||
      weight <= 0
    ) {
      return;
    }

    const pad = Math.max(0, paddingPx);
    const x0 = rect.x - pad;
    const y0 = rect.y - pad;
    const x1 = rect.x + rect.width + pad;
    const y1 = rect.y + rect.height + pad;

    if (x1 < 0 || x0 > safeWidth || y1 < 0 || y0 > safeHeight) {
      return;
    }

    const minCol = Math.max(0, Math.floor(x0 / safeCellSize));
    const maxCol = Math.min(cols - 1, Math.floor(x1 / safeCellSize));
    const minRow = Math.max(0, Math.floor(y0 / safeCellSize));
    const maxRow = Math.min(rows - 1, Math.floor(y1 / safeCellSize));

    for (let row = minRow; row <= maxRow; row++) {
      const rowOffset = row * cols;
      for (let col = minCol; col <= maxCol; col++) {
        const idx = rowOffset + col;
        if (weight > cells[idx]) {
          cells[idx] = weight;
        }
      }
    }
  };

  const queryRectCost = (
    rect: GridRect,
    paddingPx = 2,
  ): number => {
    if (
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return 0;
    }

    const pad = Math.max(0, paddingPx);
    const x0 = rect.x - pad;
    const y0 = rect.y - pad;
    const x1 = rect.x + rect.width + pad;
    const y1 = rect.y + rect.height + pad;

    if (x1 < 0 || x0 > safeWidth || y1 < 0 || y0 > safeHeight) {
      return 0;
    }

    const minCol = Math.max(0, Math.floor(x0 / safeCellSize));
    const maxCol = Math.min(cols - 1, Math.floor(x1 / safeCellSize));
    const minRow = Math.max(0, Math.floor(y0 / safeCellSize));
    const maxRow = Math.min(rows - 1, Math.floor(y1 / safeCellSize));

    let total = 0;
    for (let row = minRow; row <= maxRow; row++) {
      const rowOffset = row * cols;
      for (let col = minCol; col <= maxCol; col++) {
        total += cells[rowOffset + col];
      }
    }
    return total;
  };

  const querySegmentCost = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    ignoreStartRadiusPx = 6,
  ): number => {
    if (
      !Number.isFinite(x1) ||
      !Number.isFinite(y1) ||
      !Number.isFinite(x2) ||
      !Number.isFinite(y2)
    ) {
      return 0;
    }

    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const ignoreR = Math.max(0, ignoreStartRadiusPx);

    if (dist <= ignoreR) {
      return 0;
    }

    const step = Math.max(0.5, safeCellSize / 2);
    const remaining = dist - ignoreR;
    const steps = Math.max(1, Math.ceil(remaining / step));

    let total = 0;
    let lastIdx = -1;

    for (let s = 0; s <= steps; s++) {
      const along = ignoreR + (remaining * s) / steps;
      const t = along / dist;
      const sx = x1 + dx * t;
      const sy = y1 + dy * t;

      if (sx < 0 || sx >= safeWidth || sy < 0 || sy >= safeHeight) {
        continue;
      }

      const col = Math.min(cols - 1, Math.max(0, Math.floor(sx / safeCellSize)));
      const row = Math.min(rows - 1, Math.max(0, Math.floor(sy / safeCellSize)));
      const idx = row * cols + col;

      if (idx !== lastIdx) {
        total += cells[idx];
        lastIdx = idx;
      }
    }

    return total;
  };

  const clear = (): void => {
    cells.fill(0);
  };

  return {
    width: safeWidth,
    height: safeHeight,
    cellSize: safeCellSize,
    cols,
    rows,
    markPolyline,
    markPoint,
    markRect,
    queryRectCost,
    querySegmentCost,
    clear,
  };
}
