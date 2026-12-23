import { describe, expect, it } from 'vitest';
import {
  createOccupancyGrid,
  estimateLabelWidth,
  formatLogTickSci,
  parseScientificText,
  placeFloatingBox,
  placeSmartLabels,
  type GridRect,
} from './index';

function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

describe('occupancyGrid', () => {
  it('returns 0 in free areas, > 0 on diagonal/vertical polylines, and >= 1000 on marked rects', () => {
    const grid = createOccupancyGrid(400, 300, 4);

    // Free area before marking
    expect(grid.queryRectCost({ x: 20, y: 20, width: 60, height: 24 })).toBe(0);

    // Diagonal polyline crossing (100, 50) -> (220, 170), with an invalid NaN point ignored
    grid.markPolyline([
      { x: 100, y: 50 },
      { x: 220, y: 170 },
      { x: Number.NaN, y: 100 },
      { x: 300, y: 40 },
      { x: 300, y: 240 }, // vertical segment at x = 300
    ]);

    // Still free away from curves
    expect(grid.queryRectCost({ x: 10, y: 220, width: 60, height: 24 })).toBe(0);

    // Intersecting diagonal curve
    expect(grid.queryRectCost({ x: 145, y: 95, width: 30, height: 20 })).toBeGreaterThan(0);

    // Intersecting vertical curve
    expect(grid.queryRectCost({ x: 290, y: 120, width: 20, height: 30 })).toBeGreaterThan(0);

    // Marked rectangle (e.g., legend or label)
    grid.markRect({ x: 20, y: 20, width: 80, height: 30 }, 1000, 3);
    expect(grid.queryRectCost({ x: 30, y: 25, width: 20, height: 15 })).toBeGreaterThanOrEqual(1000);
  });

  it('evaluates leader line segment crossings while ignoring the anchor start radius', () => {
    const grid = createOccupancyGrid(400, 300, 4);
    // Anchor point itself is on a curve at x=100, y=150
    grid.markPoint(100, 150, 4, 120);
    // Vertical obstacle at x=160
    grid.markPolyline([
      { x: 160, y: 50 },
      { x: 160, y: 250 },
    ]);

    // Segment going left into open space: ignores anchor radius (6px), hits nothing
    expect(grid.querySegmentCost(100, 150, 50, 150, 8)).toBe(0);

    // Segment going right crosses the vertical obstacle at x=160
    expect(grid.querySegmentCost(100, 150, 200, 150, 8)).toBeGreaterThan(0);
  });
});

describe('smartLegend', () => {
  it('avoids curves occupying top-left and top-right corners and picks a free corner with zero collision', () => {
    const bounds = { width: 500, height: 320 };
    const grid = createOccupancyGrid(bounds.width, bounds.height, 4);

    // Curve sweeping across the entire upper band (covering top-left, top-center, top-right)
    grid.markPolyline([
      { x: 0, y: 35 },
      { x: 250, y: 30 },
      { x: 500, y: 40 },
    ]);

    const box = placeFloatingBox(grid, { width: 120, height: 50 }, bounds);

    expect(box.collisionCost).toBe(0);
    expect(box.needsHeadroom).toBe(false);
    expect(['bottom-right', 'bottom-left']).toContain(box.corner);

    // A second floating box (e.g. R² summary) must not overlap the first one
    const secondBox = placeFloatingBox(grid, { width: 110, height: 42 }, bounds);
    expect(secondBox.collisionCost).toBe(0);
    expect(secondBox.corner).not.toBe(box.corner);
    expect(rectsOverlap(box, secondBox)).toBe(false);
  });

  it('flags needsHeadroom when every candidate corner collides with curves', () => {
    const bounds = { width: 300, height: 200 };
    const grid = createOccupancyGrid(bounds.width, bounds.height, 4);

    // Fill both top and bottom bands with curves
    grid.markPolyline([
      { x: 0, y: 25 },
      { x: 300, y: 25 },
    ]);
    grid.markPolyline([
      { x: 0, y: 175 },
      { x: 300, y: 175 },
    ]);

    const box = placeFloatingBox(grid, { width: 100, height: 40 }, bounds);
    expect(box.collisionCost).toBeGreaterThan(0);
    expect(box.needsHeadroom).toBe(true);
  });
});

describe('smartLabeler', () => {
  it('separates two nearby anchors crossed by a curve with no label-label overlap and zero curve collision', () => {
    const bounds = { width: 600, height: 360 };
    const grid = createOccupancyGrid(bounds.width, bounds.height, 4);

    // Horizontal curve passing right through both nearby anchors (e.g. T_g and Exo in DTA)
    grid.markPolyline([
      { x: 20, y: 180 },
      { x: 580, y: 180 },
    ]);
    grid.markPoint(250, 180, 5, 120);
    grid.markPoint(268, 180, 5, 120);

    const placed = placeSmartLabels(
      grid,
      [
        { id: 'tg', text: 'T_g = 105,0 °C', anchorX: 250, anchorY: 180, priority: 10 },
        { id: 'exo', text: 'T_{máx} = 118,5 °C', anchorX: 268, anchorY: 180, priority: 8 },
      ],
      bounds,
    );

    expect(placed).toHaveLength(2);
    const [tg, exo] = placed;

    expect(rectsOverlap(tg, exo)).toBe(false);
    expect(tg.collisionCost).toBe(0);
    expect(exo.collisionCost).toBe(0);
    expect(tg.leaderLine).not.toBeNull();
    expect(exo.leaderLine).not.toBeNull();
  });

  it('strictly clamps all labels inside plotBounds with zero clipping at edges', () => {
    const bounds = { width: 420, height: 260 };
    const grid = createOccupancyGrid(bounds.width, bounds.height, 4);

    const placed = placeSmartLabels(
      grid,
      [
        { id: 'tl', text: 'T_{on} = 210 °C', anchorX: 2, anchorY: 2, priority: 10 },
        { id: 'tr', text: 'Crossover: ω_c = 10,0 rad/s', anchorX: 418, anchorY: 4, priority: 9 },
        { id: 'bl', text: 'E_g = 3,20 eV', anchorX: 4, anchorY: 258, priority: 8 },
        { id: 'br', text: 'λ_max = 525 nm', anchorX: 416, anchorY: 256, priority: 7 },
      ],
      bounds,
      { margin: 6 },
    );

    for (const label of placed) {
      expect(label.x).toBeGreaterThanOrEqual(6);
      expect(label.y).toBeGreaterThanOrEqual(6);
      expect(label.x + label.width).toBeLessThanOrEqual(bounds.width - 6);
      expect(label.y + label.height).toBeLessThanOrEqual(bounds.height - 6);
    }
  });

  it('never places labels inside an already-marked legend box', () => {
    const bounds = { width: 500, height: 320 };
    const grid = createOccupancyGrid(bounds.width, bounds.height, 4);

    // Place a legend at top-right (default)
    const legend = placeFloatingBox(grid, { width: 140, height: 60 }, bounds);
    expect(legend.corner).toBe('top-right');

    // Anchor right next to the legend's lower-left edge
    const [label] = placeSmartLabels(
      grid,
      [
        {
          id: 'peak',
          text: 'D_WH = 32 nm',
          anchorX: legend.x - 8,
          anchorY: legend.y + legend.height / 2,
          priority: 10,
          preferredSide: 'right', // even if preferredSide points into legend, must avoid it
        },
      ],
      bounds,
    );

    expect(rectsOverlap(label, legend)).toBe(false);
    expect(label.collisionCost).toBe(0);
  });

  it('estimates conservative label widths for scientific strings', () => {
    const shortW = estimateLabelWidth('T_g', 11);
    const longW = estimateLabelWidth('Crossover: ω_c = 10,0 rad/s', 11);
    expect(shortW).toBeGreaterThan(12);
    expect(longW).toBeGreaterThan(shortW * 4);
  });
});

describe('richSvgText', () => {
  it('parses scientific subscripts and superscripts with zero raw underscores or carets', () => {
    const samples = [
      'T_g = 105,0 °C',
      'Crossover: ω_c = 10,0 rad/s',
      'λ_max = 525 nm',
      'ln(ε_v)',
      'D_WH = 32 nm',
      'k_q',
      '10^{-1}',
      'T_{máx} = 412 °C',
      'cm^{-1}',
      "G'_0 = 120 Pa",
    ];

    for (const sample of samples) {
      const tokens = parseScientificText(sample);
      expect(tokens.length).toBeGreaterThan(0);
      expect(tokens.some((t) => t.script !== 'normal')).toBe(true);

      const joined = tokens.map((t) => t.text).join('');
      expect(joined).not.toContain('_');
      expect(joined).not.toContain('^');
      expect(joined).not.toContain('{');
      expect(joined).not.toContain('}');
    }

    expect(parseScientificText('T_g = 105,0 °C')).toEqual([
      { text: 'T', script: 'normal' },
      { text: 'g', script: 'sub' },
      { text: ' = 105,0 °C', script: 'normal' },
    ]);

    expect(parseScientificText('λ_max = 525 nm')).toEqual([
      { text: 'λ', script: 'normal' },
      { text: 'max', script: 'sub' },
      { text: ' = 525 nm', script: 'normal' },
    ]);

    expect(parseScientificText('10^{-1}')).toEqual([
      { text: '10', script: 'normal' },
      { text: '-1', script: 'sup' },
    ]);
  });

  it('leaves plain strings without scientific markup unchanged', () => {
    expect(parseScientificText('Temperatura (°C)')).toEqual([
      { text: 'Temperatura (°C)', script: 'normal' },
    ]);
  });

  it('preserves snake_case filenames/identifiers literally without turning underscores into subscripts', () => {
    const snakeSamples = [
      'rpe_tortura_zno_gauss_drift',
      'a_b_c',
      'sample_01_xband',
      'amostra_zno_9450mhz',
    ];

    for (const sample of snakeSamples) {
      const tokens = parseScientificText(sample);
      expect(tokens).toEqual([{ text: sample, script: 'normal' }]);
      expect(tokens.some((t) => t.script !== 'normal')).toBe(false);
    }

    // Scientific symbols continue to produce subscripts/superscripts as expected
    expect(parseScientificText('g_iso = 2,0036')).toEqual([
      { text: 'g', script: 'normal' },
      { text: 'iso', script: 'sub' },
      { text: ' = 2,0036', script: 'normal' },
    ]);
    expect(parseScientificText('ΔB_pp = 0,18 mT')).toEqual([
      { text: 'ΔB', script: 'normal' },
      { text: 'pp', script: 'sub' },
      { text: ' = 0,18 mT', script: 'normal' },
    ]);
    expect(parseScientificText('ω_c = 10^{-1} rad/s')).toEqual([
      { text: 'ω', script: 'normal' },
      { text: 'c', script: 'sub' },
      { text: ' = 10', script: 'normal' },
      { text: '-1', script: 'sup' },
      { text: ' rad/s', script: 'normal' },
    ]);
  });

  it('formats logarithmic ticks cleanly with PT-BR decimal comma and Unicode superscripts', () => {
    expect(formatLogTickSci(0.01)).toBe('10⁻²');
    expect(formatLogTickSci(0.1)).toBe('0,1');
    expect(formatLogTickSci(1)).toBe('1');
    expect(formatLogTickSci(10)).toBe('10');
    expect(formatLogTickSci(100)).toBe('10²');
    expect(formatLogTickSci(1000)).toBe('10³');
    expect(formatLogTickSci(0.5)).toBe('0,5');
  });
});
