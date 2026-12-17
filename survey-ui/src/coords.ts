import type { Calibration } from "./types";

export interface Pixel {
  x: number;
  y: number;
}

export interface Meters {
  x: number;
  y: number;
}

/** Pixels-per-meter and orthonormal basis from origin→axis calibration. */
export function calibrationBasis(cal: Calibration) {
  const dx = cal.axisPixelX - cal.originPixelX;
  const dy = cal.axisPixelY - cal.originPixelY;
  const pixelLength = Math.hypot(dx, dy);
  if (pixelLength < 1e-6 || cal.axisLengthMeters <= 0) {
    throw new Error("Calibration segment is too short or invalid.");
  }

  const metersPerPixel = cal.axisLengthMeters / pixelLength;
  const ux = dx / pixelLength;
  const uy = dy / pixelLength;
  // Perpendicular in image space (rotate +90° in screen coords → room +Y)
  const vx = -uy;
  const vy = ux;

  return { metersPerPixel, ux, uy, vx, vy, pixelLength };
}

export function metersToPixel(cal: Calibration, m: Meters): Pixel {
  const { metersPerPixel, ux, uy, vx, vy } = calibrationBasis(cal);
  const pxPerMeter = 1 / metersPerPixel;
  return {
    x: cal.originPixelX + m.x * pxPerMeter * ux + m.y * pxPerMeter * vx,
    y: cal.originPixelY + m.x * pxPerMeter * uy + m.y * pxPerMeter * vy,
  };
}

export function pixelToMeters(cal: Calibration, p: Pixel): Meters {
  const { metersPerPixel, ux, uy, vx, vy } = calibrationBasis(cal);
  const rx = p.x - cal.originPixelX;
  const ry = p.y - cal.originPixelY;
  // Project onto unit axes; axes are orthonormal so dot products suffice
  const alongAxis = rx * ux + ry * uy;
  const alongPerp = rx * vx + ry * vy;
  return {
    x: alongAxis * metersPerPixel,
    y: alongPerp * metersPerPixel,
  };
}
