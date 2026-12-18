import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";

/** Serves /blob?mb=N of uncached bytes so phones/laptops can stress the LAN/AP path. */
function blobPlugin(): Plugin {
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
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "*");
      res.end();
      return;
    }

    const url = new URL(raw, "http://localhost");
    const mb = Math.min(
      200,
      Math.max(1, Number(url.searchParams.get("mb") ?? "8") || 8),
    );
    const total = mb * 1024 * 1024;
    const chunkSize = 64 * 1024;
    const chunk = Buffer.alloc(chunkSize, 0x61);

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(total));
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");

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
  plugins: [blobPlugin()],
  server: {
    host: true,
    port: 5174,
    cors: true,
  },
  preview: {
    host: true,
    port: 5174,
    cors: true,
  },
});
