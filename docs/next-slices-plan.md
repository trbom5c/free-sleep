# Next Slices — scoped from platform conversations (2026-12-29)

Reference implementation evaluated: knowdz-cloud `web/src/components/cards/RootZoneChart.tsx`
(549 lines) + `web/src/stores/chartViewStore.ts` — the SDI-12 probe chart
(multi-axis, window chips, overview brush, sync hover, click-solo, prediction,
stats sidebar, shared persisted view). Swonal app sessions evaluated via
pi-roam admin access; the chart work lives in knowdz-cloud.

## DST answer (from Server Status screenshot)

Not a bug: December is standard time — **PST is correct**; moment-timezone
flips to PDT automatically in summer. The real nit: `StatusPage`/`StatusRow`
format with the *viewer's* browser zone (`moment(ts).format('... z')`),
not the Pod's configured timezone, and show an abbreviation only.
Fix in Slice 10a: display in `settings.timeZone` (already fetched for the
app) and append the numeric offset (`UTC-08:00`) so DST state is explicit.

## Slice 10 — Interactive vitals chart (RootZoneChart pattern)

Replace `VitalsLineChart` (@mui/x-charts, single metric) with a
`VitalsChart` built on Recharts (ComposedChart), mirroring knowdz:

- Three y-axes: heart rate / HRV / breathing rate, one chart, per-axis
  fixed ranges (HR 40–100, HRV 10–200, BR 8–25) — same constants as
  `analytics/validate_biometrics.py`.
- Window chips: 1h / 6h / 12h / 24h / 48h / 3d / 5d (shared persisted
  `chartViewStore`, same localStorage shape as knowdz).
- Overview brush (mini chart + drag window) below the main chart.
- Hover: crosshair + synced tooltip (HR/HRV/BR at the nearest sample),
  isolated overlay component so hover doesn't re-render the chart tree.
- Click legend = solo a trace; shift+click = toggle.
- Right-side stats table: MAX / MIN / Mean / Range per trace in window.
- Sleep-period bands (ReferenceArea) from sleep records; bed-exit markers.
- No API caching; data from existing `/api/metrics/vitals`.

## Slice 11 — Sleep & movement chart upgrade

- `SleepBarChart` / `MovementChart`: same window chips + shared view
  store + hover sync across charts on the Data page.
- Score overlay: nightly `analytics_reports` scores as markers on the
  sleep chart (from Slice 6 API); Insights trend mini-chart reuses the
  same component.

## Slice 12 — Scheduler fixes (from user notes)

- Per-day drafts: preserve unsaved edits when switching day tabs;
  Save writes only the days actually edited (not one day copied to all
  checked days).
- Vibration ramp: `vibrationStartIntensity` → `vibrationEndIntensity`
  (linear over the vibration window) instead of the single static
  `vibrationIntensity` 1–100; `vibrationPattern` `double|rise` retained.
- Collect remaining UI optimizations the user located.

## Sensor inventory (from NATS JetStream + Franken, 2026-12-30)

Exposed locally (all decoded or decodable):
- `raw.sens.piezo` — piezo presence/movement (biometrics)
- `raw.sens.capsense` — capacitance presence
- `raw.frz.temp` ✅ — ambient, heat-sink, per-side temps (ambient_temps)
- `raw.sens.bedtemp` ✅ — per-zone mattress temps (bed_temps)
- Franken DEVICE_STATUS — current/target temp, secondsRemaining (ETA),
  isOn, waterLevel (boolean float-switch), isPriming, gains, LED,
  cover/hub versions, wifiStrength, taps (gesture counts)
- Presence (in-memory, from cap/piezo)

Undecoded (publish only while cover is active — sample next night):
- `raw.frz.health`, `raw.sens.health` — likely fan/pump/thermostat state
- `raw.log` — device log stream

Not exposed locally at all: fan speed, pump duty, coolant flow —
closed-loop cover internals, only in Eight Sleep's cloud API.
Heat-sink temp (`hs`) is the cooling-effort proxy.

## Slice 14 — Direct schedule chart editing ✅ (shipped)
## Slice 15 — Live vitals streaming ✅ (shipped)
## Slice 16 — Autopilot I: ambient compensation (next)

- When room ambient (raw.frz.temp) moves ±3°F from the evening baseline,
  shift the day's target temps by half the delta (clamped ±3°F) and/or
  pre-cool/pre-heat 20 min earlier. Owner-configurable, off by default.
- Water-low auto-prime: prime when DEVICE_STATUS waterLevel == false
  (already surfaced as a notification; add auto-prime action).
- Control-quality boost: if center-zone bedtemp lags target >2°F for
  10 min while on, extend duration by 15 min (max once per side/night).

## Slice 13 — Finish the platform

- Step 18: `setup_ssh.sh` (key auth on 8822). Step 19: verify WAN block.
- U-Boot bash-boot pass: write `free-sleep-stream.service` into the
  lower rootfs so the streamer survives reboot (installer already emits it).
- Cover test: timezone set in UI, hot/cold sides with Franken connected.
- First-night validation run of `analytics/validate_biometrics.py`
  once calibration produces vitals.
