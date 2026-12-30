# Free Sleep — Resume Checkpoint
Date: 2026-12-30 (late evening)

## State: Slices 0–17 + autopilot shipped. Raw telemetry pipeline FIXED (raw_mem).

Fork `trbom5c/free-sleep` (upstream `throwaway31265/free-sleep`), local clone
`/mnt/storage/projects/free-sleep`, `main` clean and pushed.
Plan docs: `docs/auth-and-analytics-plan.md`, `docs/next-slices-plan.md`.

## Access
- Pod 3 (A18), FCC ID `2AYXT61100001`, IP `192.168.2.229/24`, Wi-Fi `car-gue-iot`.
- SSH: key `/home/superuser/keys/pod_free_sleep` (durable, NOT /tmp),
  `ssh -i /home/superuser/keys/pod_free_sleep -p 8822 -o UserKnownHostsFile=/home/superuser/keys/known_hosts root@192.168.2.229`.
  Laptop key (DESKTOP-HA80O3K) also in authorized_keys. sshd enabled.
  Host key regenerates each boot — `ssh-keygen -R '[192.168.2.229]:8822'` if needed.
- Atom S3 Lite console bridge: `192.168.2.193` — web terminal :80 (WS :81),
  TCP :2323, OTA :3232 (password `podconsole`). Terminal emulator with
  history, Ctrl-C/X/U, paste, copy, custom context menu.
- Pod passwords: root + rewt set via chpasswd (in chat history; do NOT write here).
- Calibox: Kali Pi `192.168.2.127` (FTDI /dev/ttyUSB0, 921600) — backup serial path.
- Analytics config: `/home/superuser/free-sleep-analytics/pod.cfg` (mode 600).
  Analytics service account: partner role (login lockout 10/15min per user+IP).
- ai-server damage-control hooks block: `systemctl` lifecycle verbs, `rm -rf`,
  `~/.ssh`, `*.env` writes — hand those to the user via the Atom/SSH.

## Persistence model (ramoverlay)
- `/persistent/tracks` (direct mmcblk0p8) is the ONLY durable content store:
  free-sleep/, volta/, free-sleep-data/ (DB), venv/, python-modules/,
  boot-staging/, authorized_keys (bind-mounted at boot), wifi-watchdog.sh.
- Boot units in lower rootfs (mmcblk0p5, written via U-Boot bash boot):
  free-sleep-boot, free-sleep, free-sleep-stream, sshd — all enabled.
- `free-sleep-boot.sh` recreates bind mounts every boot. `scripts/persistent/`
  holds the unit sources + `persist-ssh-stream.sh`.
- `dac.service` masked (Free Sleep owns dac.sock). JetStream uploader publishes
  to `raw_mem` (memory mode) — Free Sleep subscribes to `raw_mem`/`rawmem.*`
  (fixed 2026-12-30; was subscribing to the empty file stream `raw`).

## Slices shipped (all pushed)
0–9: persistent install, auth (users/sessions, scrypt, Bearer, lockout,
     helmet), user mgmt, analytics core (ai-server timer), insights UI,
     wrap-up email (SMTP live: notifications@arguello.email /
     @cardinale.email → jazzy@arguello.email, anthony@cardinale.email),
     LLM insights via :7067 bearer proxy + MCP (stdio + SSE farm
     mcpo.cardinale.email/servers/free-sleep/sse), PWA, biometrics
     (Sentry disabled by default, stream heartbeat).
10–13: interactive vitals chart, movement chart + score markers,
     scheduler per-day drafts + vibration ramp, SSH/WAN/persistence.
14: direct schedule chart editing (click add / drag retarget / right-click
     delete; power-on point draggable; uses real drawing area).
15: live vitals SSE + detail panes (trends, sparklines, session stats),
     presence pane, ambient pane, thermal per-zone pane.
16: ambient compensation (user rule table: minDriftF/shiftF/preheatMinutes,
     baseline at first adjustment of night), water-low auto-prime,
     control-quality boost (center lag >2°F 10 min → +15 min duration).
17: Atom web terminal emulator (cursor, ANSI, history, paste, copy).
Fixes: awake-in-bed detection (sustained piezo activity != sleep);
     stale health presentation (>12h → warning) + clear-stale endpoint;
     eMMC Type B 0x0b = warning; loopback POST /api/services health webhook;
     raw_mem subscriptions; piezo empty-data ValueError;
     analyze-sleep/health pipelines.

## Autopilot / settings (all ON)
- Nap mode both sides: 68°F, 120s presence → on, 300s absence → off.
- Ambient compensation both sides: rules ±3/±6°F, shifts -1/-3/+1/+3,
  preheat 20 min on the ±6 rules.
- Water-low auto-prime + control-quality boost: always-on in napWatcher.

## Current data state (2026-12-30)
- ambient_temps + bed_temps flowing (raw_mem fix). health_temps pipeline
  built (frzHealth: fan RPM, pump V/A/mode, flowrate, TEC) — needs deploy
  (migration 20261230020000 + stream restart) to start recording.
- Vitals: 1 row so far. Calibration needs 5 min empty bed (will complete
  daytime). Analyze sleep: clean "No usable piezo data" until data flows.
- Analytics: occupancy-driven (15-min timer; presence clear + 30-min settle;
  idempotent via .processed.json state).

## Open / next
- Deploy health_temps migration + stream restart (code committed, not yet
  migrated on Pod).
- First-night vitals validation (`analytics/validate_biometrics.py`) +
  first LLM wrap-up email check.
- `raw.sens.health` + `raw.log` still undecoded (sample when cover active).
- Android app (Capacitor) — deferred, only if wanted.
- Slot B (mmcblk0p7) unpatched (boot_a only).
- Prune tracks junk (tarball, .b64 files) to free space.

## Sensor inventory (all local, decoded unless noted)
piezo, capsense, frz.temp (amb/hs/left/right), bedtemp (per-zone),
frz.health (fan/pump/TEC — pipeline built), Franken DEVICE_STATUS
(temps, secondsRemaining, waterLevel bool, priming, wifi, taps),
presence. NOT local: fan speed beyond frz.health, pump duty, coolant flow
(closed-loop internals, cloud-only).
