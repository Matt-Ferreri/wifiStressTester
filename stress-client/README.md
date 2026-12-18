# Stress client

Generate adjustable WiFi load from a **laptop or phone browser**, or headless from a **Pi/laptop via Python**. Pair with `survey-ui` to plot speed samples on a floor plan.

## Browser (laptop + phone)

```bash
cd stress-client
npm install
npm run dev
```

- Opens on port **5174** (`--host` so phones on the same LAN can connect).
- Find your laptop LAN IP, then on a phone open `http://<laptop-ip>:5174`.
- Leave **Download URL** blank to use the built-in `/blob` endpoint (traffic goes laptop ↔ phone over the AP).
- Or paste a campus HTTP mirror URL.

### Stress strength

| Control | Effect |
|---------|--------|
| **Light / Medium / Heavy** | 2 / 6 / 12 concurrent download workers |
| **Custom workers** | 1–24 parallel streams |
| **Pause between requests** | Milliseconds of idle per worker after each download (higher = gentler) |
| **Chunk size (MB)** | Payload size per local `/blob` request |

**Start stress** / **Stop** on one device. Walk with a phone using `survey-ui` **Walk survey**, which runs the speed test and saves the sample on the map. **Run speed test** here is still available for a one-off sample.

## Python CLI (laptop / Raspberry Pi)

Needs only the standard library:

```bash
# Stress for 60s at medium intensity against a URL
python python/stress_client.py stress --url http://<host>:5174/blob?mb=8 --preset medium

# Custom strength: 4 workers, 200ms pause
python python/stress_client.py stress --url http://<host>:5174/blob?mb=8 --workers 4 --pause-ms 200 --duration 120

# One speed sample (prints JSON you can merge into a survey run)
python python/stress_client.py speed --url http://<host>:5174/blob?mb=16
```

Run the Vite app (or `npm run preview` after build) on one machine to serve `/blob`, and point other devices at it.

## Safety

Authorized networks and windows only. Start on **Light**, escalate only as needed, and stop if you impact production classroom traffic.
