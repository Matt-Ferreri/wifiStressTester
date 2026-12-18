import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";

const MAX_MEASURE_MB = 32;

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".localhost")
  );
}

/** Same-origin proxy so the browser can time a campus/internet download without CORS. */
function measurePlugin(): Plugin {
  const handler = async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const raw = req.url ?? "";
    if (!raw.startsWith("/measure")) {
      next();
      return;
    }

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.end();
      return;
    }

    try {
      const incoming = new URL(raw, "http://localhost");
      const targetRaw = incoming.searchParams.get("url") ?? "";
      const target = new URL(targetRaw);
      if (target.protocol !== "http:" && target.protocol !== "https:") {
        throw new Error("Only http/https URLs are allowed");
      }
      if (isBlockedHost(target.hostname)) {
        throw new Error("Refusing to proxy localhost targets");
      }
      const maxMb = Math.min(
        MAX_MEASURE_MB,
        Math.max(1, Number(incoming.searchParams.get("maxMb") ?? "8") || 8),
      );
      const maxBytes = maxMb * 1024 * 1024;
      const upstream = await fetch(target, {
        redirect: "follow",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!upstream.ok || !upstream.body) {
        throw new Error(`Upstream HTTP ${upstream.status}`);
      }

      res.statusCode = 200;
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Cache-Control", "no-store");
      const reader = upstream.body.getReader();
      let sent = 0;
      while (sent < maxBytes) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        const slice =
          sent + value.byteLength > maxBytes
            ? value.subarray(0, maxBytes - sent)
            : value;
        res.write(Buffer.from(slice));
        sent += slice.byteLength;
      }
      await reader.cancel().catch(() => undefined);
      res.end();
    } catch (err) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "text/plain");
      res.end(err instanceof Error ? err.message : "measure failed");
    }
  };

  return {
    name: "wifi-measure-proxy",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next);
      });
    },
  };
}

/** Serves /blob?mb=N so a phone on the classroom SSID can measure real Wi-Fi. */
function blobPlugin(): Plugin {
  const cors = (res: ServerResponse) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");
  };

  const handler = (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const raw = req.url ?? "";
    if (!raw.startsWith("/blob")) {
      next();
      return;
    }

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      cors(res);
      res.end();
      return;
    }

    const url = new URL(raw, "http://localhost");
    const mb = Math.min(
      200,
      Math.max(1, Number(url.searchParams.get("mb") ?? "16") || 16),
    );
    const total = mb * 1024 * 1024;
    const chunkSize = 64 * 1024;
    const chunk = Buffer.alloc(chunkSize, 0x61);

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(total));
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    cors(res);

    let sent = 0;
    let stopped = false;
    res.on("close", () => {
      stopped = true;
    });

    const push = () => {
      while (!stopped && sent < total) {
        const n = Math.min(chunkSize, total - sent);
        const piece = n === chunkSize ? chunk : chunk.subarray(0, n);
        const ok = res.write(piece);
        sent += n;
        if (!ok) {
          res.once("drain", push);
          return;
        }
      }
      if (!stopped) res.end();
    };
    push();
  };

  return {
    name: "wifi-blob-server",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  plugins: [blobPlugin(), measurePlugin()],
  server: {
    host: true,
    port: 5173,
    open: false,
    cors: true,
  },
  preview: {
    host: true,
    port: 5173,
    cors: true,
  },
  build: {
    outDir: "dist",
  },
});
