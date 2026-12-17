import "./style.css";
import {
  PRESET_WORKERS,
  StressEngine,
  runSpeedTest,
  type IntensityPreset,
} from "./load";

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("#app missing");
const app: HTMLDivElement = root;

const engine = new StressEngine();
let speedAbort: AbortController | null = null;
let lastSpeed: {
  downlinkMbps: number;
  bytes: number;
  durationMs: number;
  at: string;
} | null = null;

app.innerHTML = `
  <header>
    <h1>WiFi Stress Client</h1>
    <p>
      Run this on a laptop or phone on the classroom SSID. Adjust stress strength,
      hammer downloads, then run a speed sample you can paste into the survey map.
    </p>
  </header>

  <section class="card warn-banner">
    <p class="hint" style="margin:0">
      Authorized testing only. Start light, watch for impact on nearby users, and stop if you disrupt class traffic.
      Default target is this app’s local <code>/blob</code> — open this page via your laptop’s LAN IP on a phone so traffic crosses the AP.
    </p>
  </section>

  <section class="card warn-banner" id="localhost-warn" hidden>
    <p class="hint" style="margin:0">
      <strong>You are on localhost.</strong> Speed/stress against blank URL measures loopback (RAM/CPU), not Wi‑Fi —
      multi‑Gbps results are expected and meaningless for AP capacity.
      Use a phone/another laptop at <code>http://&lt;this-PC-LAN-IP&gt;:5174</code>, or paste a remote/campus download URL.
    </p>
  </section>

  <section class="card">
    <h2>Target</h2>
    <div class="field">
      <label for="url">Download URL (blank = local /blob)</label>
      <input id="url" type="text" placeholder="Leave blank for built-in blob, or paste a campus mirror URL" />
    </div>
    <div class="field">
      <label for="chunk">Chunk size per request (MB)</label>
      <input id="chunk" type="number" min="1" max="200" step="1" value="8" />
    </div>
    <p class="hint" id="lan-hint"></p>
  </section>

  <section class="card">
    <h2>Stress strength</h2>
    <div class="row" id="presets">
      <button class="btn" type="button" data-preset="light">Light (2)</button>
      <button class="btn" type="button" data-preset="medium">Medium (6)</button>
      <button class="btn" type="button" data-preset="heavy">Heavy (12)</button>
      <button class="btn" type="button" data-preset="custom">Custom</button>
    </div>
    <div class="field" style="margin-top:0.75rem">
      <label for="workers">Concurrent workers: <strong id="workers-label">6</strong></label>
      <input id="workers" type="range" min="1" max="24" step="1" value="6" />
    </div>
    <div class="field">
      <label for="pause">Pause between requests (ms) — higher = gentler</label>
      <input id="pause" type="number" min="0" max="5000" step="50" value="0" />
    </div>
    <div class="row">
      <button class="btn primary" type="button" id="btn-start">Start stress</button>
      <button class="btn danger" type="button" id="btn-stop" disabled>Stop</button>
      <span class="pill"><span class="dot" id="run-dot"></span><span id="run-label">Idle</span></span>
    </div>
  </section>

  <section class="card">
    <h2>Live stress stats</h2>
    <div class="stat-grid">
      <div class="stat"><span class="k">Throughput</span><span class="v" id="s-mbps">0.0</span></div>
      <div class="stat"><span class="k">Downloaded</span><span class="v" id="s-bytes">0 B</span></div>
      <div class="stat"><span class="k">OK / fail</span><span class="v" id="s-req">0 / 0</span></div>
      <div class="stat"><span class="k">Workers</span><span class="v" id="s-workers">0</span></div>
    </div>
  </section>

  <section class="card">
    <h2>Speed sample</h2>
    <p class="hint">Runs one timed download (same target). Use while stress is on or off, then copy into survey-ui.</p>
    <div class="row">
      <button class="btn primary" type="button" id="btn-speed">Run speed test</button>
      <button class="btn" type="button" id="btn-copy" disabled>Copy sample JSON</button>
    </div>
    <div class="stat-grid" style="margin-top:0.75rem">
      <div class="stat"><span class="k">Downlink</span><span class="v" id="speed-mbps">—</span></div>
      <div class="stat"><span class="k">Duration</span><span class="v" id="speed-ms">—</span></div>
      <div class="stat"><span class="k">Bytes</span><span class="v" id="speed-bytes">—</span></div>
      <div class="stat"><span class="k">When</span><span class="v" id="speed-at" style="font-size:0.85rem">—</span></div>
    </div>
    <pre class="copy" id="sample-json">No sample yet.</pre>
  </section>
`;

const els = {
  url: app.querySelector<HTMLInputElement>("#url")!,
  chunk: app.querySelector<HTMLInputElement>("#chunk")!,
  workers: app.querySelector<HTMLInputElement>("#workers")!,
  workersLabel: app.querySelector<HTMLElement>("#workers-label")!,
  pause: app.querySelector<HTMLInputElement>("#pause")!,
  start: app.querySelector<HTMLButtonElement>("#btn-start")!,
  stop: app.querySelector<HTMLButtonElement>("#btn-stop")!,
  runDot: app.querySelector<HTMLSpanElement>("#run-dot")!,
  runLabel: app.querySelector<HTMLSpanElement>("#run-label")!,
  sMbps: app.querySelector<HTMLElement>("#s-mbps")!,
  sBytes: app.querySelector<HTMLElement>("#s-bytes")!,
  sReq: app.querySelector<HTMLElement>("#s-req")!,
  sWorkers: app.querySelector<HTMLElement>("#s-workers")!,
  speedBtn: app.querySelector<HTMLButtonElement>("#btn-speed")!,
  copyBtn: app.querySelector<HTMLButtonElement>("#btn-copy")!,
  speedMbps: app.querySelector<HTMLElement>("#speed-mbps")!,
  speedMs: app.querySelector<HTMLElement>("#speed-ms")!,
  speedBytes: app.querySelector<HTMLElement>("#speed-bytes")!,
  speedAt: app.querySelector<HTMLElement>("#speed-at")!,
  sampleJson: app.querySelector<HTMLPreElement>("#sample-json")!,
  lanHint: app.querySelector<HTMLParagraphElement>("#lan-hint")!,
  localhostWarn: app.querySelector<HTMLElement>("#localhost-warn")!,
};

function isLoopbackHost(): boolean {
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function isLikelyLocalOnlyTest(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return isLoopbackHost();
  try {
    const u = new URL(trimmed, window.location.href);
    return (
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1" ||
      u.hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(2)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

function setPreset(preset: IntensityPreset) {
  for (const btn of app.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
    btn.classList.toggle("active", btn.dataset.preset === preset);
  }
  if (preset !== "custom") {
    els.workers.value = String(PRESET_WORKERS[preset]);
    els.workersLabel.textContent = els.workers.value;
  }
}

function readConfig() {
  return {
    url: els.url.value,
    workers: Number(els.workers.value) || 1,
    chunkMb: Math.min(200, Math.max(1, Number(els.chunk.value) || 8)),
    pauseMs: Math.max(0, Number(els.pause.value) || 0),
  };
}

function syncLanHint() {
  const host = window.location.host;
  const proto = window.location.protocol;
  els.lanHint.innerHTML = `On another device, open <code>${proto}//&lt;this-laptop-LAN-IP&gt;:${window.location.port || (proto === "https:" ? "443" : "80")}</code> (dev default port <code>5174</code>). Current page host: <code>${host}</code>.`;
}

engine.subscribe((stats) => {
  els.sMbps.textContent = `${stats.mbps.toFixed(1)} Mbps`;
  els.sBytes.textContent = formatBytes(stats.bytes);
  els.sReq.textContent = `${stats.requestsOk} / ${stats.requestsFail}`;
  els.sWorkers.textContent = String(stats.workers);
  els.runDot.classList.toggle("on", stats.running);
  els.runLabel.textContent = stats.running ? "Stressing" : "Idle";
  els.start.disabled = stats.running;
  els.stop.disabled = !stats.running;
});

for (const btn of app.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
  btn.addEventListener("click", () => {
    setPreset(btn.dataset.preset as IntensityPreset);
  });
}

els.workers.addEventListener("input", () => {
  els.workersLabel.textContent = els.workers.value;
  setPreset("custom");
});

els.start.addEventListener("click", () => {
  const config = readConfig();
  void engine.start(config);
});

els.stop.addEventListener("click", () => {
  engine.stop();
});

els.speedBtn.addEventListener("click", async () => {
  speedAbort?.abort();
  speedAbort = new AbortController();
  els.speedBtn.disabled = true;
  try {
    const config = readConfig();
    const result = await runSpeedTest({
      url: config.url,
      chunkMb: Math.max(config.chunkMb, 16),
      signal: speedAbort.signal,
    });
    lastSpeed = {
      ...result,
      at: new Date().toISOString(),
    };
    els.speedMbps.textContent = `${result.downlinkMbps.toFixed(1)} Mbps`;
    els.speedMs.textContent = `${result.durationMs.toFixed(0)} ms`;
    els.speedBytes.textContent = formatBytes(result.bytes);
    els.speedAt.textContent = new Date(lastSpeed.at).toLocaleTimeString();
    const localOnly = isLikelyLocalOnlyTest(config.url);
    const sample = {
      timestamp: lastSpeed.at,
      x: 0,
      y: 0,
      downlinkMbps: Number(result.downlinkMbps.toFixed(2)),
      uplinkMbps: null,
      latencyMs: null,
      notes: localOnly
        ? "LOCALHOST/loopback test — not a Wi-Fi measurement; re-run via LAN IP or remote URL"
        : "speed sample from stress-client — set x/y in survey-ui",
    };
    els.sampleJson.textContent = JSON.stringify(sample, null, 2);
    els.copyBtn.disabled = false;
    if (localOnly) {
      els.speedMbps.textContent = `${result.downlinkMbps.toFixed(1)} Mbps (not Wi‑Fi)`;
    }
  } catch (err) {
    els.sampleJson.textContent =
      err instanceof Error ? err.message : "Speed test failed";
    els.copyBtn.disabled = true;
  } finally {
    els.speedBtn.disabled = false;
  }
});

els.copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.sampleJson.textContent || "");
    els.copyBtn.textContent = "Copied";
    window.setTimeout(() => {
      els.copyBtn.textContent = "Copy sample JSON";
    }, 1200);
  } catch {
    els.copyBtn.textContent = "Copy failed";
  }
});

setPreset("medium");
syncLanHint();
els.localhostWarn.hidden = !isLoopbackHost();
