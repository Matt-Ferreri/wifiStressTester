#!/usr/bin/env python3
"""LAN stress agent for a laptop stand-in or a Raspberry Pi.

The survey UI can start/stop load here. Campus SSIDs with client isolation
cannot carry these control calls; use a hotspot/travel-router control network.
"""

from __future__ import annotations

import argparse
import json
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlparse


PRESETS = {"light": 2, "medium": 6, "heavy": 12}


class StressState:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.threads: list[threading.Thread] = []
        self.running = False
        self.url = ""
        self.workers = 0
        self.pause_ms = 0
        self.bytes_total = 0
        self.ok = 0
        self.fail = 0
        self.started_at: float | None = None

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            elapsed = (time.time() - self.started_at) if self.started_at else 0.0
            mbps = (
                (self.bytes_total * 8) / (elapsed * 1_000_000) if elapsed > 0 else 0.0
            )
            return {
                "running": self.running,
                "url": self.url,
                "workers": self.workers,
                "pauseMs": self.pause_ms,
                "bytes": self.bytes_total,
                "ok": self.ok,
                "fail": self.fail,
                "mbps": round(mbps, 2),
            }


STATE = StressState()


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


def worker_loop(url: str, pause_ms: int, timeout: float) -> None:
    while not STATE.stop.is_set():
        try:
            n = download_once(with_cache_buster(url), timeout=timeout)
            with STATE.lock:
                STATE.bytes_total += n
                STATE.ok += 1
        except Exception:
            with STATE.lock:
                STATE.fail += 1
        if pause_ms > 0 and STATE.stop.wait(pause_ms / 1000.0):
            break


def start_stress(url: str, workers: int, pause_ms: int) -> None:
    stop_stress()
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("url must be http or https")
    STATE.stop = threading.Event()
    with STATE.lock:
        STATE.running = True
        STATE.url = url
        STATE.workers = workers
        STATE.pause_ms = pause_ms
        STATE.bytes_total = 0
        STATE.ok = 0
        STATE.fail = 0
        STATE.started_at = time.time()
        STATE.threads = [
            threading.Thread(
                target=worker_loop,
                args=(url, pause_ms, 30.0),
                daemon=True,
            )
            for _ in range(workers)
        ]
        threads = list(STATE.threads)
    for thread in threads:
        thread.start()


def stop_stress() -> None:
    STATE.stop.set()
    with STATE.lock:
        threads = list(STATE.threads)
        STATE.threads = []
        STATE.running = False
    for thread in threads:
        thread.join(timeout=1.5)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, code: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self.path.startswith("/health") or self.path.startswith("/status"):
            self._json(200, {"ok": True, **STATE.snapshot()})
            return
        self._json(404, {"ok": False, "error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            self._json(400, {"ok": False, "error": "invalid json"})
            return

        if self.path.startswith("/stress/stop"):
            stop_stress()
            self._json(200, {"ok": True, **STATE.snapshot()})
            return

        if self.path.startswith("/stress/start"):
            url = str(data.get("url") or "").strip()
            preset = str(data.get("preset") or "").strip()
            workers = int(data.get("workers") or PRESETS.get(preset, 6))
            workers = max(1, min(24, workers))
            pause_ms = max(0, int(data.get("pauseMs") or 0))
            try:
                start_stress(url, workers, pause_ms)
            except Exception as exc:
                self._json(400, {"ok": False, "error": str(exc)})
                return
            self._json(200, {"ok": True, **STATE.snapshot()})
            return

        self._json(404, {"ok": False, "error": "not found"})


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"pi-agent listening on http://{args.host}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        stop_stress()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
