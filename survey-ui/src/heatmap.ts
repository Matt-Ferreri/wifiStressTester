import type { MetricKey, SurveySample } from "./types";

export function sampleMetric(
  sample: SurveySample,
  metric: MetricKey,
): number | null {
  const value = sample[metric];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function metricExtent(
  samples: SurveySample[],
  metric: MetricKey,
): { min: number; max: number } | null {
  const values = samples
    .map((s) => sampleMetric(s, metric))
    .filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** Map a metric value to a color. Higher is better for throughput/RSSI; lower is better for latency. */
export function metricColor(
  value: number,
  min: number,
  max: number,
  metric: MetricKey,
): string {
  let t = max === min ? 0.5 : (value - min) / (max - min);
  t = Math.min(1, Math.max(0, t));
  if (metric === "latencyMs") t = 1 - t;

  // teal (good) → amber → rust (bad), via HSL
  const hue = 160 - t * 145; // 160 teal → 15 rust
  const sat = 62;
  const light = 42 + t * 8;
  return `hsl(${hue} ${sat}% ${light}%)`;
}

export function metricLabel(metric: MetricKey): string {
  switch (metric) {
    case "downlinkMbps":
      return "Downlink (Mbps)";
    case "uplinkMbps":
      return "Uplink (Mbps)";
    case "latencyMs":
      return "Latency (ms)";
    case "rssi":
      return "RSSI (dBm)";
  }
}
