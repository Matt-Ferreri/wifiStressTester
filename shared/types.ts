/** Survey run file format (version 1). Room coords are meters from the tapped origin. */

export interface Calibration {
  originPixelX: number;
  originPixelY: number;
  axisPixelX: number;
  axisPixelY: number;
  /** Real-world length of the origin→axis segment, meters. */
  axisLengthMeters: number;
}

export interface SurveySample {
  timestamp: string;
  x: number;
  y: number;
  downlinkMbps?: number | null;
  uplinkMbps?: number | null;
  latencyMs?: number | null;
  rssi?: number | null;
  noise?: number | null;
  ssid?: string | null;
  bssid?: string | null;
  notes?: string | null;
}

export interface SurveyRun {
  version: 1;
  runId: string;
  createdAt: string;
  ssid?: string | null;
  bssid?: string | null;
  notes?: string | null;
  floorPlanName?: string | null;
  calibration?: Calibration | null;
  samples: SurveySample[];
}
