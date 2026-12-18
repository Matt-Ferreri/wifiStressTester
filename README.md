# WiFi Classroom Survey Robot

A mobile survey tool for university WiFi technicians: a semi-autonomous wheeled robot drives a lawnmower-style path through a classroom while separate Raspberry Pis join the same SSID and generate realistic multi-client load. The robot samples throughput and signal quality at waypoints and writes results to an offline heatmap tied to a tapped floor plan.

## Problem

Classroom WiFi complaints are often intermittent. Technicians arrive after class, the room is quiet, and speeds look fine. During lectures, dozens of devices stream video, download content, and hammer the same access point. This project aims to **reproduce that load on demand** and **measure performance across the room**, not only at the door.

## Goals

- Move through a classroom on a semi-autonomous strip / lawnmower path with simple obstacle avoidance
- Stress the target SSID with multiple physical clients (spare Raspberry Pis)
- Run speed and quality samples at waypoints while stress is active
- Place results on a floor-plan heatmap using operator tap-to-set origin/scale
- Keep the first versions **offline-first** (local JSON / GeoJSON + local UI)

## Non-goals

- Full Roomba-style SLAM mapping and dock return (later, if ever)
- Pretending one radio is many clients (use real Pis on the same SSID)
- Cloud sync as a day-one requirement (add when a campus or home server is available)
- Unauthorized testing, denial-of-service tooling, or attacks on networks you do not own/operate

**Use only on networks and during windows you are authorized to test.**

## Architecture

```mermaid
flowchart LR
  op[OperatorLaptop] -->|tap floor plan start path| robot[RobotPi]
  robot -->|drive lawnmower path| room[Classroom]
  stress[StressPis] -->|join same SSID heavy traffic| ap[CampusAP]
  robot -->|speed RSSI samples at waypoints| ap
  robot -->|write GeoJSON results| local[LocalOfflineStore]
  op -->|open heatmap UI| local
```

| Role | Responsibility |
|------|----------------|
| **Robot Pi** | Motion control, obstacle avoidance, waypoint sampling (throughput, latency, RSSI/noise when available), write results with map coordinates |
| **Stress Pis** | Join the same SSID and generate scripted load (HTTP downloads, video-like streams, or iperf clients). They do not navigate |
| **Operator laptop** | Offline floor-plan UI: set origin/scale by tapping known points, start/stop survey, view heatmap from local files |

**Control link note:** Prefer a second radio (USB WiFi dongle or phone hotspot / USB tether) for robot telemetry and remote control so campus-SSID stress does not drop your RC link.

## Hardware bill of materials

You already have Raspberry Pis. Everything else is required or optional as marked.

### Robot base (required for mobility phases)

| Item | Notes |
|------|--------|
| Differential-drive wheeled chassis / small rover kit | Must carry at least one Pi + battery pack |
| Motor driver | e.g. L298N-class H-bridge or a Pi motor HAT |
| Battery pack for motors | Size for runtime you need in a classroom |
| Separate 5 V supply for the Pi | Avoid brownouts when motors surge |
| Wheel encoders | Dead-reckoning between tapped map points |

### Sensing for semi-autonomy

| Item | Priority | Notes |
|------|----------|--------|
| Bumper switches and/or ultrasonic sensors | Required first | Cheap stop / reverse / turn behavior |
| 2D lidar (e.g. RPLidar A1-class) | Nice-to-have | Better obstacle avoidance once bumpers work |

### WiFi and measurement

| Item | Priority | Notes |
|------|----------|--------|
| Robot Pi | Required | Campus WiFi for samples |
| Second radio on robot (USB WiFi dongle) | Strongly recommended | Control / telemetry off the stressed SSID |
| Stress Pis (N units) | Required for load | Same SSID as the survey target |
| USB WiFi adapters for stress Pis | Optional | If onboard radios are weak or flaky |
| Power banks + SD cards for stress Pis | Required | Portable classroom drops |
| Wired iperf3 server on same VLAN | Nice-to-have | Cleaner capacity tests than internet speed tests (USB Ethernet + laptop/Pi on LAN) |

### Operator gear

| Item | Notes |
|------|--------|
| Laptop or tablet | Floor-plan UI, start/stop, heatmap review |
| Classroom floor plans | PDF/PNG/JPG of target rooms |

**Rough starter budget (excluding Pis you already own):** about **$150–400**, depending on chassis quality and whether you add lidar.

## Software layout

```
shared/          # survey JSON schema, TypeScript types, example run
survey-ui/       # floor plan, lawnmower path, simulated robot scan, heatmap
stress-client/   # adjustable load + speed sample (browser + Python CLI)
pi-agent/        # HTTP stress agent for a laptop now, Raspberry Pi later
robot/           # (planned) drive + sensors + survey loop
```

### Run the offline survey UI

```bash
cd survey-ui
npm install
npm run dev
```

The UI binds to the LAN on **port 5173**. Until the robot exists, use **Plan path** + **Simulate scan** as a PC stand-in for the robot Pi. Campus Wi‑Fi isolation blocks peer `/blob`, so real scans should use a campus/internet download URL. Walk-survey is still available for manual samples. Details: [`survey-ui/README.md`](survey-ui/README.md).

### Run the stress / speed client (no robot required)

```bash
cd stress-client
npm install
npm run dev
```

Opens on **port 5174** and binds to the LAN (`--host`) so a phone can join the same SSID and open `http://<laptop-ip>:5174`. Use **Light / Medium / Heavy / Custom** workers plus an optional pause to alter stress strength, then **Run speed test** and copy the sample JSON into the map UI. Details: [`stress-client/README.md`](stress-client/README.md).

### Measurement defaults

- **Speed samples:** prefer `iperf3` to a known on-LAN server; fallback to HTTP download throughput against a campus mirror
- **Stress:** concurrent downloads and/or iperf from N stress Pis for realistic multi-client load
- **Localization v1:** operator sets origin + scale on the floor-plan image; robot dead-reckons along a strip path; bumps trigger stop/turn (lawnmower-style)

### Result record (schema)

Survey runs are JSON documents (`version: 1`) with room-local meters (`x`, `y`), optional floor-plan calibration, and a `samples[]` array. See [`shared/types.ts`](shared/types.ts) and [`shared/example-survey.json`](shared/example-survey.json).

| Field | Meaning |
|-------|---------|
| `runId` | Survey run identifier |
| `timestamp` | Sample time (UTC) |
| `x`, `y` | Position in room meters from tapped origin |
| `downlinkMbps`, `uplinkMbps` | Throughput samples |
| `latencyMs` | Latency / RTT if measured |
| `rssi`, `noise` | Signal metrics when the OS/driver exposes them |
| `ssid`, `bssid` | Associated network identifiers |
| `notes` | Optional operator notes |

## Offline data and heatmap workflow

1. Operator loads a floor-plan image in the local UI
2. Tap two known points (or origin + known distance) to set scale and orientation
3. Place stress Pis in the room; join the target SSID; start the stress-client
4. Start the robot survey: lawnmower path from the tapped start / zone
5. Walk-survey (or later the robot) writes waypoint samples to a local survey JSON file
6. `survey-ui` overlays a heatmap / colored points on the floor plan as samples are saved

**Later (phase 5):** sync that store to a campus or home server. No cloud vendor is locked in yet.

## Build phases

| Phase | Focus | Outcome |
|-------|--------|---------|
| **1** | Stress + speed scripts on static Pis | Prove load generation and sampling without motors |
| **2** | Floor-plan UI + manual waypoint logging | Tap map, walk the room (or place the robot by hand), log samples offline |
| **3** | Motorized remote drive | Chassis moves under operator control; still manual survey points if needed |
| **4** | Lawnmower path + avoidance | Semi-autonomous strip coverage with bumpers (then lidar) |
| **5** | Server sync | Push offline runs to a campus/home server when you have one |

## Safety and policy

- Test only on SSID / VLANs you are authorized to stress, and prefer maintenance or agreed windows
- Cap stress intensity and duration so you diagnose capacity issues without indiscriminately disrupting nearby classes
- Keep a kill switch (software stop + physical power cut) on the robot
- Label the chassis clearly (department contact, “authorized WiFi survey robot”)
- Separate motor power from logic power; watch battery voltage under load
- Do not treat this project as a WiFi attack toolkit

## Status

Charter is in place. Implemented: survey schema, walk-survey, lawnmower path planner, simulated robot scan loop, campus-safe URL measurements, `stress-client`, and `pi-agent` start/stop from the UI. Robot motors and sensors still to come.
