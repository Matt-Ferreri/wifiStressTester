# Survey UI

Offline floor-plan + heatmap viewer for WiFi classroom survey runs.

```bash
npm install
npm run dev
```

- **Demo plan** — synthetic classroom image + [`../shared/example-survey.json`](../shared/example-survey.json)
- **Calibrate** — tap origin, tap a known-length axis, set meters
- **Plan path** — tap two opposite corners to build a lawnmower route
- **Simulate scan** — PC stand-in for the robot: visit each waypoint, optionally speed-test, save samples
- **Stress agents** — start/stop `pi-agent` processes from the UI
- **Walk survey** — tap where you are standing; the app runs a speed test and saves the sample at that point
- **Add sample** — click the plan and enter metrics by hand
- **Load / Export JSON** — version-1 runs from [`../shared/survey-result.schema.json`](../shared/survey-result.schema.json)

## PC stand-in until the robot exists

1. `npm run dev`
2. Load/calibrate a floor plan, or click **Demo plan** then **Demo path**
3. Leave **Run a real speed test** unchecked for a dry-run animation
4. For real scans on campus, paste a campus/internet download URL. Campus Wi‑Fi isolation blocks peer `/blob`.
5. Click **Simulate scan**

## Stress agents

```bash
python ../pi-agent/agent.py --port 8080
```

Add `http://127.0.0.1:8080` in the UI, set a download URL, then **Start all**. Control calls need a network that allows device-to-device traffic.
