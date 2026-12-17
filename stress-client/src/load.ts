export type IntensityPreset = "light" | "medium" | "heavy" | "custom";

export interface StressConfig {
  /** Download URL. Empty = local /blob from this app. */
  url: string;
  workers: number;
  /** Size of each download request in megabytes (for local blob). */
  chunkMb: number;
  /** Pause between a worker's completed request and the next, ms. */
  pauseMs: number;
}

export interface StressStats {
  running: boolean;
  workers: number;
  bytes: number;
  requestsOk: number;
  requestsFail: number;
  startedAt: number | null;
  /** Instantaneous-ish Mbps over the last tick window. */
  mbps: number;
}

export const PRESET_WORKERS: Record<Exclude<IntensityPreset, "custom">, number> =
  {
    light: 2,
    medium: 6,
    heavy: 12,
  };

export function resolveTargetUrl(url: string, chunkMb: number): string {
  const trimmed = url.trim();
  if (!trimmed) {
    return `/blob?mb=${encodeURIComponent(String(chunkMb))}&t=${Date.now()}`;
  }
  try {
    const u = new URL(trimmed, window.location.href);
    u.searchParams.set("_cb", String(Date.now()) + Math.random().toString(16).slice(2));
    return u.toString();
  } catch {
    return trimmed;
  }
}

export class StressEngine {
  private abort: AbortController | null = null;
  private workersRunning = 0;
  private bytes = 0;
  private ok = 0;
  private fail = 0;
  private startedAt: number | null = null;
  private windowBytes = 0;
  private windowStarted = 0;
  private mbps = 0;
  private timer: number | null = null;
  private onChange: ((s: StressStats) => void) | null = null;

  subscribe(cb: (s: StressStats) => void) {
    this.onChange = cb;
  }

  getStats(): StressStats {
    return {
      running: this.abort !== null,
      workers: this.workersRunning,
      bytes: this.bytes,
      requestsOk: this.ok,
      requestsFail: this.fail,
      startedAt: this.startedAt,
      mbps: this.mbps,
    };
  }

  private emit() {
    this.onChange?.(this.getStats());
  }

  async start(config: StressConfig) {
    if (this.abort) return;
    this.abort = new AbortController();
    this.bytes = 0;
    this.ok = 0;
    this.fail = 0;
    this.windowBytes = 0;
    this.windowStarted = performance.now();
    this.mbps = 0;
    this.startedAt = Date.now();
    this.workersRunning = config.workers;
    this.emit();

    this.timer = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - this.windowStarted) / 1000;
      if (dt > 0) {
        this.mbps = (this.windowBytes * 8) / (dt * 1_000_000);
      }
      this.windowBytes = 0;
      this.windowStarted = now;
      this.emit();
    }, 1000);

    const runWorker = async () => {
      while (this.abort && !this.abort.signal.aborted) {
        const target = resolveTargetUrl(config.url, config.chunkMb);
        try {
          const res = await fetch(target, {
            signal: this.abort.signal,
            cache: "no-store",
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const reader = res.body?.getReader();
          if (!reader) {
            const buf = await res.arrayBuffer();
            this.bytes += buf.byteLength;
            this.windowBytes += buf.byteLength;
          } else {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                this.bytes += value.byteLength;
                this.windowBytes += value.byteLength;
              }
            }
          }
          this.ok += 1;
        } catch (err) {
          if (this.abort?.signal.aborted) break;
          this.fail += 1;
          void err;
        }
        this.emit();
        if (config.pauseMs > 0 && this.abort && !this.abort.signal.aborted) {
          await sleep(config.pauseMs, this.abort.signal);
        }
      }
    };

    const jobs = Array.from({ length: config.workers }, () => runWorker());
    await Promise.all(jobs);
  }

  stop() {
    this.abort?.abort();
    this.abort = null;
    this.workersRunning = 0;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.mbps = 0;
    this.emit();
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const id = window.setTimeout(() => resolve(), ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(id);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

export async function runSpeedTest(opts: {
  url: string;
  chunkMb: number;
  signal?: AbortSignal;
}): Promise<{ downlinkMbps: number; bytes: number; durationMs: number }> {
  const target = resolveTargetUrl(opts.url, opts.chunkMb);
  const t0 = performance.now();
  const res = await fetch(target, { cache: "no-store", signal: opts.signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  let bytes = 0;
  const reader = res.body?.getReader();
  if (!reader) {
    const buf = await res.arrayBuffer();
    bytes = buf.byteLength;
  } else {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) bytes += value.byteLength;
    }
  }
  const durationMs = performance.now() - t0;
  const downlinkMbps = durationMs > 0 ? (bytes * 8) / (durationMs * 1000) : 0;
  return { downlinkMbps, bytes, durationMs };
}
