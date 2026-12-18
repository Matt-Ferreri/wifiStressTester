export interface Calibration {
  originPixelX: number;
  originPixelY: number;
  axisPixelX: number;
  axisPixelY: number;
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

export type MetricKey = "downlinkMbps" | "uplinkMbps" | "latencyMs" | "rssi";

export type ToolMode =
  | "calibrate"
  | "addSample"
  | "inspect"
  | "walkSurvey"
  | "planPath";
