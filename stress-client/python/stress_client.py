#!/usr/bin/env python3
"""Headless WiFi stress + speed sample client for laptop or Raspberry Pi."""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass


PRESETS = {
    "light": 2,
    "medium": 6,
    "heavy": 12,
}


@dataclass
class Stats:
    bytes_total: int = 0
    ok: int = 0
    fail: int = 0
    lock: threading.Lock = threading.Lock()

    def add_bytes(self, n: int) -> None:
        with self.lock:
            self.bytes_total += n

    def mark_ok(self) -> None:
        with self.lock:
            self.ok += 1

    def mark_fail(self) -> None:
        with self.lock:
            self.fail += 1


def download_once(url: str, timeout: float) -> int:
    req = urllib.request.Request(
        url,
        headers={"Cache-Control": "no-cache", "Pragma": "no-cache"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        total = 0
        while True:
            chunk = resp.read(64 * 1024)
            if not chunk:
                break
            total += len(chunk)
        return total


def with_cache_buster(url: str) -> str:
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}_cb={time.time_ns()}"


def worker_loop(
    url: str,
    pause_ms: int,
    timeout: float,
    stop: threading.Event,
    stats: Stats,
) -> None:
    while not stop.is_set():
        try:
            n = download_once(with_cache_buster(url), timeout=timeout)
            stats.add_bytes(n)
            stats.mark_ok()
        except Exception:
            stats.mark_fail()
        if pause_ms > 0 and stop.wait(pause_ms / 1000.0):
            break


def cmd_stress(args: argparse.Namespace) -> int:
    workers = args.workers
    if args.preset:
        workers = PRESETS[args.preset]
    stop = threading.Event()
    stats = Stats()
    threads = [
        threading.Thread(
            target=worker_loop,
            args=(args.url, args.pause_ms, args.timeout, stop, stats),
            daemon=True,
        )
        for _ in range(workers)
    ]
    print(
        f"stress start: workers={workers} pause_ms={args.pause_ms} url={args.url}",
        flush=True,
    )
    t0 = time.perf_counter()
    last_bytes = 0
    last_t = t0
    for t in threads:
        t.start()
    try:
        while time.perf_counter() - t0 < args.duration:
            time.sleep(1.0)
            now = time.perf_counter()
            with stats.lock:
                bytes_total = stats.bytes_total
                ok = stats.ok
                fail = stats.fail
            delta = bytes_total - last_bytes
            dt = now - last_t
            mbps = (delta * 8) / (dt * 1_000_000) if dt > 0 else 0.0
            print(
                f"t={now - t0:6.1f}s  {mbps:7.1f} Mbps  "
                f"total={bytes_total / (1024 * 1024):7.1f} MB  ok={ok} fail={fail}",
                flush=True,
            )
            last_bytes = bytes_total
            last_t = now
    except KeyboardInterrupt:
        print("interrupted", flush=True)
    finally:
        stop.set()
        for t in threads:
            t.join(timeout=2.0)
    return 0


def cmd_speed(args: argparse.Namespace) -> int:
    url = with_cache_buster(args.url)
    t0 = time.perf_counter()
    try:
        n = download_once(url, timeout=args.timeout)
    except urllib.error.URLError as exc:
        print(f"speed test failed: {exc}", file=sys.stderr)
        return 1
    duration_ms = (time.perf_counter() - t0) * 1000.0
    downlink = (n * 8) / (duration_ms * 1000.0) if duration_ms > 0 else 0.0
    sample = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "x": 0,
        "y": 0,
        "downlinkMbps": round(downlink, 2),
        "uplinkMbps": None,
        "latencyMs": None,
        "notes": "speed sample from stress_client.py — set x/y in survey-ui",
    }
    print(f"downlinkMbps={downlink:.2f} bytes={n} durationMs={duration_ms:.0f}")
    print(json.dumps(sample, indent=2))
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="command", required=True)

    stress = sub.add_parser("stress", help="Generate concurrent download load")
    stress.add_argument("--url", required=True, help="HTTP URL to download repeatedly")
    stress.add_argument(
        "--preset",
        choices=sorted(PRESETS.keys()),
        help="Intensity preset (overrides --workers)",
    )
    stress.add_argument("--workers", type=int, default=6, help="Concurrent workers")
    stress.add_argument(
        "--pause-ms",
        type=int,
        default=0,
        help="Pause between requests per worker (higher = gentler)",
    )
    stress.add_argument("--duration", type=float, default=60.0, help="Seconds to run")
    stress.add_argument("--timeout", type=float, default=30.0, help="Per-request timeout")
    stress.set_defaults(func=cmd_stress)

    speed = sub.add_parser("speed", help="Single download throughput sample")
    speed.add_argument("--url", required=True, help="HTTP URL to download once")
    speed.add_argument("--timeout", type=float, default=60.0)
    speed.set_defaults(func=cmd_speed)

    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
