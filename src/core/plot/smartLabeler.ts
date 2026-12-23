import type { GridRect, OccupancyGrid, PlotBounds } from './occupancyGrid';
import { parseScientificText } from './richSvgText';

export type PreferredLabelSide = 'top' | 'bottom' | 'left' | 'right' | 'auto';

export interface SmartLabelInput {
  id: string;
  text: string;
  anchorX: number;
  anchorY: number;
  priority: number;
  fontSize?: number;
  width?: number;
  height?: number;
  preferredSide?: PreferredLabelSide;
  minOffsetPx?: number;
  maxOffsetPx?: number;
}

export interface LeaderLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PlacedSmartLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Horizontal center of the label box (ideal for `textAnchor="middle"`). */
  textX: number;
  /** Baseline Y coordinate for SVG `<text>` / `<SciText>`. */
  textY: number;
  anchorX: number;
  anchorY: number;
  leaderLine: LeaderLine | null;
  collisionCost: number;
}

export interface SmartLabelOptions {
  margin?: number;
  paddingPx?: number;
  markOnGrid?: boolean;
  markWeight?: number;
  leaderThresholdPx?: number;
  leaderCostWeight?: number;
  distanceCostWeight?: number;
  preferredSideBonus?: number;
}

const NARROW_CHARS = new Set([
  'i', 'l', 'I', '1', '.', ',', ':', ';', "'", '|', '!', '(', ')', '[', ']', ' ', 't', 'f', 'j', 'r',
]);

const WIDE_CHARS = new Set([
  'W', 'M', 'm', 'w', 'Ω', 'Φ', 'Ψ', 'Δ', 'Σ', 'ω', 'σ', 'γ', 'λ', '°', '%', '@', '—', '–',
]);

function charWidthFactor(ch: string): number {
  if (NARROW_CHARS.has(ch)) return 0.38;
  if (WIDE_CHARS.has(ch)) return 0.86;
  if (ch >= 'A' && ch <= 'Z') return 0.72;
  if (ch >= 'À' && ch <= 'Þ') return 0.72;
  return 0.60;
}

/**
 * Conservatively estimates the rendered pixel width of a scientific label,
 * parsing subscript/superscript tokens and adding a +10% safety margin so
 * fallback fonts never overflow the bounding box.
 */
export function estimateLabelWidth(text: string, fontSize = 11): number {
  if (!text) return 0;
  const tokens = parseScientificText(text);
  let raw = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const scale = token.script === 'normal' ? 1 : 0.72;
    const effectiveFont = fontSize * scale;

    for (let j = 0; j < token.text.length; j++) {
      raw += charWidthFactor(token.text[j]) * effectiveFont;
    }
  }

  return Math.ceil(raw * 1.1) + 4;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

const DIRECTIONS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 0, dy: -1 },            // N
  { dx: 0.7071, dy: -0.7071 },  // NE
  { dx: 1, dy: 0 },             // E
  { dx: 0.7071, dy: 0.7071 },   // SE
  { dx: 0, dy: 1 },             // S
  { dx: -0.7071, dy: 0.7071 },  // SW
  { dx: -1, dy: 0 },            // W
  { dx: -0.7071, dy: -0.7071 }, // NW
];

function matchesPreferredSide(
  preferredSide: PreferredLabelSide,
  rect: GridRect,
  anchorX: number,
  anchorY: number,
): boolean {
  if (preferredSide === 'auto') return false;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = cx - anchorX;
  const dy = cy - anchorY;

  switch (preferredSide) {
    case 'top':
      return dy < 0 && Math.abs(dy) >= Math.abs(dx) * 0.6;
    case 'bottom':
      return dy > 0 && Math.abs(dy) >= Math.abs(dx) * 0.6;
    case 'left':
      return dx < 0 && Math.abs(dx) >= Math.abs(dy) * 0.6;
    case 'right':
      return dx > 0 && Math.abs(dx) >= Math.abs(dy) * 0.6;
  }
}

function computeLeaderLine(
  rect: GridRect,
  anchorX: number,
  anchorY: number,
  leaderThresholdPx: number,
): { leaderLine: LeaderLine | null; edgeDist: number } {
  const nearestX = clamp(anchorX, rect.x, rect.x + rect.width);
  const nearestY = clamp(anchorY, rect.y, rect.y + rect.height);
  const edgeDist = Math.hypot(nearestX - anchorX, nearestY - anchorY);

  if (edgeDist <= leaderThresholdPx) {
    return { leaderLine: null, edgeDist };
  }

  return {
    leaderLine: {
      x1: anchorX,
      y1: anchorY,
      x2: nearestX,
      y2: nearestY,
    },
    edgeDist,
  };
}

/**
 * Places scientific plot annotations in descending priority order using 24
 * radial candidates across 3 rings (near, medium, far). Strictly clamps every
 * label inside `plotBounds`, avoids curves, legends, and previously placed
 * labels, and computes minimal-crossing leader lines.
 */
export function placeSmartLabels(
  grid: OccupancyGrid,
  labels: ReadonlyArray<SmartLabelInput>,
  plotBounds: PlotBounds,
  options?: SmartLabelOptions,
): PlacedSmartLabel[] {
  if (labels.length === 0) return [];

  const margin = options?.margin ?? 6;
  const paddingPx = options?.paddingPx ?? 2;
  const markOnGrid = options?.markOnGrid ?? true;
  const markWeight = options?.markWeight ?? 1000;
  const leaderThresholdPx = options?.leaderThresholdPx ?? 10;
  const leaderCostWeight = options?.leaderCostWeight ?? 0.35;
  const distanceCostWeight = options?.distanceCostWeight ?? 0.4;
  const preferredSideBonus = options?.preferredSideBonus ?? -12;

  // Sort indices by priority descending (stable tie-breaker by original order)
  const order = labels
    .map((label, index) => ({ label, index }))
    .sort((a, b) => b.label.priority - a.label.priority || a.index - b.index);

  const results = new Array<PlacedSmartLabel>(labels.length);

  for (let o = 0; o < order.length; o++) {
    const { label, index } = order[o];
    const fontSize = label.fontSize ?? 11;
    const width = label.width ?? estimateLabelWidth(label.text, fontSize) + 4;
    const height = label.height ?? Math.ceil(fontSize * 1.45);
    const preferredSide = label.preferredSide ?? 'auto';

    const minX = Math.min(margin, Math.max(0, plotBounds.width - width));
    const maxX = Math.max(minX, plotBounds.width - width - margin);
    const minY = Math.min(margin, Math.max(0, plotBounds.height - height));
    const maxY = Math.max(minY, plotBounds.height - height - margin);

    const minOff = label.minOffsetPx ?? 18;
    const maxOff = label.maxOffsetPx ?? 60;
    const r1 = clamp(minOff, 12, Math.max(12, maxOff));
    const r3 = Math.max(r1 + 16, maxOff);
    const r2 = (r1 + r3) / 2;
    const rings = [r1, r2, r3];

    let bestRect: GridRect | null = null;
    let bestLeader: LeaderLine | null = null;
    let bestCollisionCost = Number.POSITIVE_INFINITY;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const radius = rings[rIdx];

      for (let dIdx = 0; dIdx < DIRECTIONS.length; dIdx++) {
        const { dx, dy } = DIRECTIONS[dIdx];

        let rawX: number;
        if (dx > 0.25) {
          rawX = label.anchorX + dx * radius;
        } else if (dx < -0.25) {
          rawX = label.anchorX + dx * radius - width;
        } else {
          rawX = label.anchorX - width / 2;
        }

        let rawY: number;
        if (dy > 0.25) {
          rawY = label.anchorY + dy * radius;
        } else if (dy < -0.25) {
          rawY = label.anchorY + dy * radius - height;
        } else {
          rawY = label.anchorY - height / 2;
        }

        const candidateRect: GridRect = {
          x: clamp(rawX, minX, maxX),
          y: clamp(rawY, minY, maxY),
          width,
          height,
        };

        const rectCost = grid.queryRectCost(candidateRect, paddingPx);
        const { leaderLine, edgeDist } = computeLeaderLine(
          candidateRect,
          label.anchorX,
          label.anchorY,
          leaderThresholdPx,
        );
        const segCost = leaderLine
          ? grid.querySegmentCost(
              leaderLine.x1,
              leaderLine.y1,
              leaderLine.x2,
              leaderLine.y2,
              6,
            )
          : 0;
        const distPenalty = edgeDist * distanceCostWeight;
        const sideBonus = matchesPreferredSide(
          preferredSide,
          candidateRect,
          label.anchorX,
          label.anchorY,
        )
          ? preferredSideBonus
          : 0;

        const score = rectCost + segCost * leaderCostWeight + distPenalty + sideBonus;

        if (score < bestScore) {
          bestScore = score;
          bestRect = candidateRect;
          bestLeader = leaderLine;
          bestCollisionCost = rectCost;
        }
      }
    }

    const chosenRect: GridRect = bestRect ?? {
      x: clamp(label.anchorX - width / 2, minX, maxX),
      y: clamp(label.anchorY - height / 2, minY, maxY),
      width,
      height,
    };

    if (markOnGrid) {
      grid.markRect(chosenRect, markWeight, paddingPx + 1);
    }

    results[index] = {
      id: label.id,
      text: label.text,
      x: chosenRect.x,
      y: chosenRect.y,
      width: chosenRect.width,
      height: chosenRect.height,
      textX: chosenRect.x + chosenRect.width / 2,
      textY: chosenRect.y + chosenRect.height * 0.5 + fontSize * 0.34,
      anchorX: label.anchorX,
      anchorY: label.anchorY,
      leaderLine: bestLeader,
      collisionCost: Number.isFinite(bestCollisionCost) ? bestCollisionCost : 0,
    };
  }

  return results;
}
