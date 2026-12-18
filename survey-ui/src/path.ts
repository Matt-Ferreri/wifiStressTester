import type { Meters } from "./coords";

export interface SurveyPath {
  corners: [Meters, Meters];
  spacingM: number;
  waypoints: Meters[];
}

function almostEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6;
}

/** Serpentine lawnmower coverage between two opposite corners. */
export function buildLawnmowerPath(
  cornerA: Meters,
  cornerB: Meters,
  spacingM: number,
  maxWaypoints = 80,
): SurveyPath {
  if (!(spacingM > 0)) throw new Error("Spacing must be positive.");

  const minX = Math.min(cornerA.x, cornerB.x);
  const maxX = Math.max(cornerA.x, cornerB.x);
  const minY = Math.min(cornerA.y, cornerB.y);
  const maxY = Math.max(cornerA.y, cornerB.y);
  if (almostEqual(minX, maxX) || almostEqual(minY, maxY)) {
    throw new Error("Tap two opposite corners of the survey area.");
  }

  const waypoints: Meters[] = [];
  const rows: number[] = [];
  for (let y = minY; y <= maxY + 1e-9; y += spacingM) rows.push(Math.min(y, maxY));
  if (!almostEqual(rows[rows.length - 1] ?? minY, maxY)) rows.push(maxY);

  rows.forEach((y, rowIndex) => {
    const leftToRight = rowIndex % 2 === 0;
    const xs: number[] = [];
    if (leftToRight) {
      for (let x = minX; x <= maxX + 1e-9; x += spacingM) xs.push(Math.min(x, maxX));
      if (!almostEqual(xs[xs.length - 1] ?? minX, maxX)) xs.push(maxX);
    } else {
      for (let x = maxX; x >= minX - 1e-9; x -= spacingM) xs.push(Math.max(x, minX));
      if (!almostEqual(xs[xs.length - 1] ?? maxX, minX)) xs.push(minX);
    }
    for (const x of xs) {
      const last = waypoints[waypoints.length - 1];
      if (!last || !almostEqual(last.x, x) || !almostEqual(last.y, y)) {
        waypoints.push({ x, y });
      }
    }
  });

  if (waypoints.length > maxWaypoints) {
    throw new Error(
      `Path has ${waypoints.length} waypoints. Increase spacing (max ${maxWaypoints}).`,
    );
  }

  return {
    corners: [cornerA, cornerB],
    spacingM,
    waypoints,
  };
}

export function lerp(a: Meters, b: Meters, t: number): Meters {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

export function distance(a: Meters, b: Meters): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
