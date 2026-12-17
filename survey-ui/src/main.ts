import "./style.css";
import { metersToPixel, pixelToMeters } from "./coords";
import {
  metricColor,
  metricExtent,
  metricLabel,
  sampleMetric,
} from "./heatmap";
import type {
  Calibration,
  MetricKey,
  SurveyRun,
  SurveySample,
  ToolMode,
} from "./types";
import exampleSurvey from "../../shared/example-survey.json";

const appRoot = document.querySelector<HTMLDivElement>("#app");
if (!appRoot) throw new Error("#app missing");
const app: HTMLDivElement = appRoot;

type PendingCalib = {
  origin?: { x: number; y: number };
  axis?: { x: number; y: number };
};

const state = {
  floorPlan: null as HTMLImageElement | null,
  floorPlanName: null as string | null,
  run: emptyRun(),
  mode: "calibrate" as ToolMode,
  metric: "downlinkMbps" as MetricKey,
  pendingCalib: {} as PendingCalib,
  pendingSamplePixel: null as { x: number; y: number } | null,
  selectedIndex: null as number | null,
};

function emptyRun(): SurveyRun {
  return {
    version: 1,
    runId: `run-${new Date().toISOString().slice(0, 10)}`,
    createdAt: new Date().toISOString(),
    ssid: null,
    samples: [],
    calibration: null,
    floorPlanName: null,
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

app.innerHTML = `
  <div class="shell">
    <aside class="panel">
      <div class="brand">
        <h1>WiFi Survey Map</h1>
        <p>Offline floor-plan heatmap. Calibrate in meters, drop or load samples, export JSON.</p>
      </div>

      <div class="section">
        <h2>Floor plan</h2>
        <div class="row">
          <button class="btn primary" type="button" id="btn-floorplan">Load image</button>
          <button class="btn" type="button" id="btn-demo-plan">Demo plan</button>
        </div>
        <input class="file-input" id="file-floorplan" type="file" accept="image/*" />
        <p class="stat" id="floorplan-stat">No floor plan loaded</p>
      </div>

      <div class="section">
        <h2>Survey data</h2>
        <div class="row">
          <button class="btn" type="button" id="btn-load-run">Load JSON</button>
          <button class="btn" type="button" id="btn-demo-run">Load demo</button>
          <button class="btn" type="button" id="btn-export">Export JSON</button>
        </div>
        <input class="file-input" id="file-run" type="file" accept="application/json,.json" />
        <div class="field">
          <label for="run-id">Run ID</label>
          <input id="run-id" type="text" />
        </div>
        <div class="field">
          <label for="run-ssid">SSID</label>
          <input id="run-ssid" type="text" placeholder="Campus-Secure" />
        </div>
        <p class="stat" id="sample-stat">0 samples</p>
      </div>

      <div class="section">
        <h2>Tools</h2>
        <div class="row">
          <button class="btn" type="button" data-mode="calibrate" id="mode-calibrate">Calibrate</button>
          <button class="btn" type="button" data-mode="addSample" id="mode-add">Add sample</button>
          <button class="btn" type="button" data-mode="inspect" id="mode-inspect">Inspect</button>
        </div>
        <p class="hint" id="tool-hint"></p>
        <div class="field">
          <label for="axis-meters">Calibration length (m)</label>
          <input id="axis-meters" type="number" min="0.1" step="0.1" value="10" />
        </div>
        <button class="btn" type="button" id="btn-clear-calib">Clear calibration</button>
      </div>

      <div class="section">
        <h2>Heatmap metric</h2>
        <div class="field">
          <label for="metric">Color by</label>
          <select id="metric">
            <option value="downlinkMbps">Downlink Mbps</option>
            <option value="uplinkMbps">Uplink Mbps</option>
            <option value="latencyMs">Latency ms</option>
            <option value="rssi">RSSI dBm</option>
          </select>
        </div>
        <div class="legend">
          <div class="legend-bar" aria-hidden="true"></div>
          <div class="legend-labels">
            <span id="legend-good">better</span>
            <span id="legend-bad">worse</span>
          </div>
        </div>
      </div>

      <div class="section" id="sample-editor" hidden>
        <h2>Sample at click</h2>
        <form class="sample-form" id="sample-form">
          <p class="stat" id="pending-xy">—</p>
          <div class="grid2">
            <div class="field">
              <label for="dl">Downlink Mbps</label>
              <input id="dl" name="downlinkMbps" type="number" step="0.1" />
            </div>
            <div class="field">
              <label for="ul">Uplink Mbps</label>
              <input id="ul" name="uplinkMbps" type="number" step="0.1" />
            </div>
            <div class="field">
              <label for="lat">Latency ms</label>
              <input id="lat" name="latencyMs" type="number" step="0.1" />
            </div>
            <div class="field">
              <label for="rssi">RSSI dBm</label>
              <input id="rssi" name="rssi" type="number" step="1" />
            </div>
          </div>
          <div class="field">
            <label for="sample-notes">Notes</label>
            <input id="sample-notes" name="notes" type="text" />
          </div>
          <div class="row">
            <button class="btn primary" type="submit">Save sample</button>
            <button class="btn" type="button" id="btn-cancel-sample">Cancel</button>
          </div>
        </form>
      </div>

      <div class="section" id="inspect-panel" hidden>
        <h2>Selected sample</h2>
        <pre class="stat" id="inspect-body" style="white-space:pre-wrap;margin:0"></pre>
        <button class="btn" type="button" id="btn-delete-sample">Delete sample</button>
      </div>
    </aside>

    <main class="stage">
      <div class="stage-header">
        <span class="mode" id="mode-label">Mode: calibrate</span>
        <span class="stat" id="cursor-stat">Move over the plan for coordinates</span>
      </div>
      <div class="canvas-wrap" id="canvas-wrap">
        <div class="empty" id="empty">
          <strong>Load a floor plan to begin</strong>
          Use a classroom PNG/JPG, or click Demo plan to try the workflow with synthetic data.
        </div>
        <canvas id="map" hidden></canvas>
      </div>
      <div class="toast" id="toast"></div>
    </main>
  </div>
`;

const els = {
  canvas: app.querySelector<HTMLCanvasElement>("#map")!,
  empty: app.querySelector<HTMLDivElement>("#empty")!,
  floorStat: app.querySelector<HTMLParagraphElement>("#floorplan-stat")!,
  sampleStat: app.querySelector<HTMLParagraphElement>("#sample-stat")!,
  toolHint: app.querySelector<HTMLParagraphElement>("#tool-hint")!,
  modeLabel: app.querySelector<HTMLSpanElement>("#mode-label")!,
  cursorStat: app.querySelector<HTMLSpanElement>("#cursor-stat")!,
  runId: app.querySelector<HTMLInputElement>("#run-id")!,
  runSsid: app.querySelector<HTMLInputElement>("#run-ssid")!,
  axisMeters: app.querySelector<HTMLInputElement>("#axis-meters")!,
  metric: app.querySelector<HTMLSelectElement>("#metric")!,
  legendGood: app.querySelector<HTMLSpanElement>("#legend-good")!,
  legendBad: app.querySelector<HTMLSpanElement>("#legend-bad")!,
  sampleEditor: app.querySelector<HTMLDivElement>("#sample-editor")!,
  inspectPanel: app.querySelector<HTMLDivElement>("#inspect-panel")!,
  pendingXy: app.querySelector<HTMLParagraphElement>("#pending-xy")!,
  inspectBody: app.querySelector<HTMLPreElement>("#inspect-body")!,
  sampleForm: app.querySelector<HTMLFormElement>("#sample-form")!,
  fileFloor: app.querySelector<HTMLInputElement>("#file-floorplan")!,
  fileRun: app.querySelector<HTMLInputElement>("#file-run")!,
  toast: app.querySelector<HTMLDivElement>("#toast")!,
};

const maybeCtx = els.canvas.getContext("2d");
if (!maybeCtx) throw new Error("2D canvas unavailable");
const ctx: CanvasRenderingContext2D = maybeCtx;

function toast(message: string) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  window.setTimeout(() => els.toast.classList.remove("show"), 2200);
}

function syncFormFromRun() {
  els.runId.value = state.run.runId;
  els.runSsid.value = state.run.ssid ?? "";
  els.sampleStat.textContent = `${state.run.samples.length} sample${
    state.run.samples.length === 1 ? "" : "s"
  }`;
}

function setMode(mode: ToolMode) {
  state.mode = mode;
  state.pendingSamplePixel = null;
  els.sampleEditor.hidden = true;
  for (const btn of app.querySelectorAll<HTMLButtonElement>("[data-mode]")) {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  }
  els.modeLabel.textContent = `Mode: ${mode}`;
  const hints: Record<ToolMode, string> = {
    calibrate:
      "Click origin on the plan, then a second point along a known wall/aisle. Enter that length in meters.",
    addSample:
      "Click a location on the calibrated plan, fill metrics, and save. Requires calibration.",
    inspect: "Click a sample marker to inspect or delete it.",
  };
  els.toolHint.textContent = hints[mode];
  draw();
}

function setFloorPlan(img: HTMLImageElement, name: string) {
  state.floorPlan = img;
  state.floorPlanName = name;
  state.run.floorPlanName = name;
  els.canvas.width = img.naturalWidth;
  els.canvas.height = img.naturalHeight;
  els.canvas.hidden = false;
  els.empty.hidden = true;
  els.floorStat.textContent = `${name} · ${img.naturalWidth}×${img.naturalHeight}px`;
  draw();
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not load image"));
    };
    img.src = url;
  });
}

function makeDemoFloorPlan(): HTMLImageElement {
  const w = 720;
  const h = 560;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f3efe6";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#2c3640";
  g.lineWidth = 4;
  g.strokeRect(40, 40, w - 80, h - 80);
  g.fillStyle = "#d9d2c5";
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      const x = 100 + col * 95;
      const y = 100 + row * 75;
      g.fillRect(x, y, 70, 45);
      g.strokeStyle = "#6b7783";
      g.lineWidth = 1.5;
      g.strokeRect(x, y, 70, 45);
    }
  }
  g.fillStyle = "#2c3640";
  g.font = "600 22px Source Sans 3, sans-serif";
  g.fillText("Room 101 (demo)", 50, 30);
  g.font = "14px IBM Plex Mono, monospace";
  g.fillText("10 m →", 80, 545);

  const img = new Image();
  img.src = c.toDataURL("image/png");
  // Ensure dimensions available synchronously after decode for callers that await
  return img;
}

async function ensureDemoPlanDecoded(): Promise<HTMLImageElement> {
  const img = makeDemoFloorPlan();
  if (img.complete && img.naturalWidth > 0) return img;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("demo plan failed"));
  });
  return img;
}

function parseRun(data: unknown): SurveyRun {
  if (!data || typeof data !== "object") throw new Error("Invalid JSON");
  const obj = data as Partial<SurveyRun>;
  if (obj.version !== 1 || !Array.isArray(obj.samples)) {
    throw new Error("Expected a version 1 survey run with samples[]");
  }
  return {
    version: 1,
    runId: String(obj.runId ?? uid("run")),
    createdAt: String(obj.createdAt ?? new Date().toISOString()),
    ssid: obj.ssid ?? null,
    bssid: obj.bssid ?? null,
    notes: obj.notes ?? null,
    floorPlanName: obj.floorPlanName ?? state.floorPlanName,
    calibration: obj.calibration ?? null,
    samples: obj.samples as SurveySample[],
  };
}

function canvasPoint(event: MouseEvent): { x: number; y: number } {
  const rect = els.canvas.getBoundingClientRect();
  const scaleX = els.canvas.width / rect.width;
  const scaleY = els.canvas.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

function drawCalibration(cal: Calibration) {
  ctx.save();
  ctx.strokeStyle = "#d4a017";
  ctx.fillStyle = "#d4a017";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cal.originPixelX, cal.originPixelY);
  ctx.lineTo(cal.axisPixelX, cal.axisPixelY);
  ctx.stroke();
  for (const p of [
    { x: cal.originPixelX, y: cal.originPixelY },
    { x: cal.axisPixelX, y: cal.axisPixelY },
  ]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = "12px IBM Plex Mono, monospace";
  ctx.fillText("origin", cal.originPixelX + 8, cal.originPixelY - 8);
  ctx.fillText(
    `${cal.axisLengthMeters} m`,
    (cal.originPixelX + cal.axisPixelX) / 2 + 8,
    (cal.originPixelY + cal.axisPixelY) / 2 - 8,
  );
  ctx.restore();
}

function drawPendingCalib() {
  const { origin, axis } = state.pendingCalib;
  ctx.save();
  ctx.fillStyle = "#5eb0d8";
  if (origin) {
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (origin && axis) {
    ctx.strokeStyle = "#5eb0d8";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(axis.x, axis.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSamples() {
  const cal = state.run.calibration;
  if (!cal) return;
  const extent = metricExtent(state.run.samples, state.metric);
  state.run.samples.forEach((sample, index) => {
    const pixel = metersToPixel(cal, { x: sample.x, y: sample.y });
    const value = sampleMetric(sample, state.metric);
    const color =
      value !== null && extent
        ? metricColor(value, extent.min, extent.max, state.metric)
        : "#9aabba";
    ctx.save();
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.strokeStyle = index === state.selectedIndex ? "#fff" : "rgb(0 0 0 / 45%)";
    ctx.lineWidth = index === state.selectedIndex ? 3 : 1.5;
    ctx.arc(pixel.x, pixel.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
}

function drawHeatSoft() {
  const cal = state.run.calibration;
  if (!cal || state.run.samples.length === 0) return;
  const extent = metricExtent(state.run.samples, state.metric);
  if (!extent) return;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const sample of state.run.samples) {
    const value = sampleMetric(sample, state.metric);
    if (value === null) continue;
    const pixel = metersToPixel(cal, { x: sample.x, y: sample.y });
    const color = metricColor(value, extent.min, extent.max, state.metric);
    const gradient = ctx.createRadialGradient(
      pixel.x,
      pixel.y,
      4,
      pixel.x,
      pixel.y,
      56,
    );
    gradient.addColorStop(0, hslaFromHsl(color, 0.38));
    gradient.addColorStop(1, hslaFromHsl(color, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(pixel.x, pixel.y, 56, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function hslaFromHsl(hsl: string, alpha: number): string {
  // hsl(160 62% 42%) → hsla(160, 62%, 42%, a)
  const m = /hsl\((\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\)/.exec(
    hsl,
  );
  if (!m) return `rgba(0,0,0,${alpha})`;
  return `hsla(${m[1]}, ${m[2]}%, ${m[3]}%, ${alpha})`;
}

function updateLegend() {
  const extent = metricExtent(state.run.samples, state.metric);
  const label = metricLabel(state.metric);
  if (!extent) {
    els.legendGood.textContent = "better";
    els.legendBad.textContent = "worse";
    return;
  }
  if (state.metric === "latencyMs") {
    els.legendGood.textContent = `${extent.min.toFixed(0)} ms`;
    els.legendBad.textContent = `${extent.max.toFixed(0)} ms`;
  } else if (state.metric === "rssi") {
    els.legendGood.textContent = `${extent.max.toFixed(0)} dBm`;
    els.legendBad.textContent = `${extent.min.toFixed(0)} dBm`;
  } else {
    els.legendGood.textContent = `${extent.max.toFixed(0)} Mbps`;
    els.legendBad.textContent = `${extent.min.toFixed(0)} Mbps`;
  }
  void label;
}

function draw() {
  if (!state.floorPlan) return;
  ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
  ctx.drawImage(state.floorPlan, 0, 0);
  drawHeatSoft();
  if (state.run.calibration) drawCalibration(state.run.calibration);
  drawPendingCalib();
  drawSamples();
  if (state.pendingSamplePixel) {
    ctx.save();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      state.pendingSamplePixel.x,
      state.pendingSamplePixel.y,
      12,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }
  updateLegend();
  syncFormFromRun();
}

function finishCalibration() {
  const { origin, axis } = state.pendingCalib;
  const meters = Number(els.axisMeters.value);
  if (!origin || !axis || !(meters > 0)) {
    toast("Need two taps and a positive length");
    return;
  }
  state.run.calibration = {
    originPixelX: origin.x,
    originPixelY: origin.y,
    axisPixelX: axis.x,
    axisPixelY: axis.y,
    axisLengthMeters: meters,
  };
  state.pendingCalib = {};
  toast("Calibration saved");
  draw();
}

function nearestSample(pixel: { x: number; y: number }): number | null {
  const cal = state.run.calibration;
  if (!cal) return null;
  let best = null as number | null;
  let bestDist = 16;
  state.run.samples.forEach((sample, index) => {
    const p = metersToPixel(cal, { x: sample.x, y: sample.y });
    const d = Math.hypot(p.x - pixel.x, p.y - pixel.y);
    if (d < bestDist) {
      bestDist = d;
      best = index;
    }
  });
  return best;
}

function showInspect(index: number | null) {
  state.selectedIndex = index;
  if (index === null) {
    els.inspectPanel.hidden = true;
    draw();
    return;
  }
  const sample = state.run.samples[index];
  els.inspectPanel.hidden = false;
  els.inspectBody.textContent = JSON.stringify(sample, null, 2);
  draw();
}

els.canvas.addEventListener("mousemove", (event) => {
  if (!state.floorPlan) return;
  const pixel = canvasPoint(event);
  if (state.run.calibration) {
    try {
      const m = pixelToMeters(state.run.calibration, pixel);
      els.cursorStat.textContent = `px ${pixel.x.toFixed(0)},${pixel.y.toFixed(0)} · m ${m.x.toFixed(2)}, ${m.y.toFixed(2)}`;
      return;
    } catch {
      /* ignore */
    }
  }
  els.cursorStat.textContent = `px ${pixel.x.toFixed(0)},${pixel.y.toFixed(0)}`;
});

els.canvas.addEventListener("click", (event) => {
  if (!state.floorPlan) return;
  const pixel = canvasPoint(event);

  if (state.mode === "calibrate") {
    if (!state.pendingCalib.origin) {
      state.pendingCalib.origin = pixel;
      toast("Origin set — click axis point");
      draw();
      return;
    }
    state.pendingCalib.axis = pixel;
    finishCalibration();
    return;
  }

  if (state.mode === "addSample") {
    if (!state.run.calibration) {
      toast("Calibrate the plan first");
      return;
    }
    state.pendingSamplePixel = pixel;
    const meters = pixelToMeters(state.run.calibration, pixel);
    els.pendingXy.textContent = `x=${meters.x.toFixed(2)} m, y=${meters.y.toFixed(2)} m`;
    els.sampleEditor.hidden = false;
    draw();
    return;
  }

  if (state.mode === "inspect") {
    showInspect(nearestSample(pixel));
  }
});

app.querySelector("#btn-floorplan")!.addEventListener("click", () => {
  els.fileFloor.click();
});

els.fileFloor.addEventListener("change", async () => {
  const file = els.fileFloor.files?.[0];
  if (!file) return;
  try {
    const img = await loadImageFromFile(file);
    setFloorPlan(img, file.name);
    toast("Floor plan loaded");
  } catch {
    toast("Failed to load image");
  }
  els.fileFloor.value = "";
});

app.querySelector("#btn-demo-plan")!.addEventListener("click", async () => {
  const img = await ensureDemoPlanDecoded();
  setFloorPlan(img, "demo-room-101.png");
  state.run = parseRun(exampleSurvey);
  state.pendingCalib = {};
  syncFormFromRun();
  setMode("inspect");
  toast("Demo plan + samples loaded");
  draw();
});

app.querySelector("#btn-load-run")!.addEventListener("click", () => {
  els.fileRun.click();
});

els.fileRun.addEventListener("change", async () => {
  const file = els.fileRun.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    state.run = parseRun(JSON.parse(text));
    state.pendingCalib = {};
    syncFormFromRun();
    toast("Survey JSON loaded");
    draw();
  } catch (err) {
    toast(err instanceof Error ? err.message : "Invalid survey JSON");
  }
  els.fileRun.value = "";
});

app.querySelector("#btn-demo-run")!.addEventListener("click", async () => {
  if (!state.floorPlan) {
    const img = await ensureDemoPlanDecoded();
    setFloorPlan(img, "demo-room-101.png");
  }
  state.run = parseRun(exampleSurvey);
  syncFormFromRun();
  toast("Demo survey loaded");
  draw();
});

app.querySelector("#btn-export")!.addEventListener("click", () => {
  state.run.runId = els.runId.value.trim() || state.run.runId;
  state.run.ssid = els.runSsid.value.trim() || null;
  state.run.floorPlanName = state.floorPlanName;
  const blob = new Blob([JSON.stringify(state.run, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${state.run.runId}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast("Exported survey JSON");
});

app.querySelector("#btn-clear-calib")!.addEventListener("click", () => {
  state.run.calibration = null;
  state.pendingCalib = {};
  toast("Calibration cleared");
  draw();
});

els.axisMeters.addEventListener("change", () => {
  if (state.run.calibration) {
    state.run.calibration.axisLengthMeters = Number(els.axisMeters.value) || 1;
    draw();
  } else if (state.pendingCalib.origin && state.pendingCalib.axis) {
    finishCalibration();
  }
});

els.metric.addEventListener("change", () => {
  state.metric = els.metric.value as MetricKey;
  draw();
});

els.runId.addEventListener("change", () => {
  state.run.runId = els.runId.value.trim() || state.run.runId;
});

els.runSsid.addEventListener("change", () => {
  state.run.ssid = els.runSsid.value.trim() || null;
});

for (const btn of app.querySelectorAll<HTMLButtonElement>("[data-mode]")) {
  btn.addEventListener("click", () => setMode(btn.dataset.mode as ToolMode));
}

els.sampleForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!state.run.calibration || !state.pendingSamplePixel) return;
  const meters = pixelToMeters(state.run.calibration, state.pendingSamplePixel);
  const fd = new FormData(els.sampleForm);
  const num = (key: string) => {
    const raw = String(fd.get(key) ?? "").trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const sample: SurveySample = {
    timestamp: new Date().toISOString(),
    x: meters.x,
    y: meters.y,
    downlinkMbps: num("downlinkMbps"),
    uplinkMbps: num("uplinkMbps"),
    latencyMs: num("latencyMs"),
    rssi: num("rssi"),
    notes: String(fd.get("notes") ?? "").trim() || null,
    ssid: state.run.ssid,
  };
  state.run.samples.push(sample);
  state.pendingSamplePixel = null;
  els.sampleEditor.hidden = true;
  els.sampleForm.reset();
  toast("Sample added");
  draw();
});

app.querySelector("#btn-cancel-sample")!.addEventListener("click", () => {
  state.pendingSamplePixel = null;
  els.sampleEditor.hidden = true;
  draw();
});

app.querySelector("#btn-delete-sample")!.addEventListener("click", () => {
  if (state.selectedIndex === null) return;
  state.run.samples.splice(state.selectedIndex, 1);
  showInspect(null);
  toast("Sample deleted");
});

syncFormFromRun();
setMode("calibrate");
