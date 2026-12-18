# Pi / laptop stress agent

Small HTTP service the survey UI can start and stop. Run it on a laptop now, or copy it to a Raspberry Pi later.

```bash
python agent.py --port 8080
```

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Reachability + current load stats |
| `POST /stress/start` | JSON `{ "url", "preset"\|"workers", "pauseMs" }` |
| `POST /stress/stop` | Stop workers |

Campus Wi‑Fi with client isolation cannot carry these control calls. Use a hotspot or travel router for PC ↔ agent control, and keep stress downloads on a campus/internet URL.
