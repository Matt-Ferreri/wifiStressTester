export function resolveTargetUrl(url: string, chunkMb: number): string {
  const trimmed = url.trim();
  if (!trimmed) {
    return `/blob?mb=${encodeURIComponent(String(chunkMb))}&t=${Date.now()}`;
  }
  try {
    const u = new URL(trimmed, window.location.href);
    u.searchParams.set(
      "_cb",
      String(Date.now()) + Math.random().toString(16).slice(2),
    );
    return u.toString();
  } catch {
    return trimmed;
  }
}

export function isLoopbackHost(hostname = window.location.hostname): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function isLikelyLocalOnlyTest(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return isLoopbackHost();
  try {
    const u = new URL(trimmed, window.location.href);
    return isLoopbackHost(u.hostname);
  } catch {
    return false;
  }
}

function measureTarget(url: string, chunkMb: number): string {
  const trimmed = url.trim();
  if (!trimmed) return resolveTargetUrl("", chunkMb);
  try {
    const parsed = new URL(trimmed, window.location.href);
    if (parsed.origin === window.location.origin) {
      return resolveTargetUrl(trimmed, chunkMb);
    }
  } catch {
    /* fall through to proxy */
  }
  const params = new URLSearchParams({
    url: trimmed,
    maxMb: String(chunkMb),
    t: String(Date.now()),
  });
  return `/measure?${params.toString()}`;
}

export async function runSpeedTest(opts: {
  url: string;
  chunkMb: number;
  signal?: AbortSignal;
}): Promise<{ downlinkMbps: number; bytes: number; durationMs: number }> {
  const target = measureTarget(opts.url, opts.chunkMb);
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
