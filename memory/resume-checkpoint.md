# Free Sleep — Resume Checkpoint
Date: 2026-12-30 (late)

## State: Slices 0–15 + awake-detection + nap/ambient/bedtemp shipped

Fork `trbom5c/free-sleep` (upstream `throwaway31265/free-sleep`), local clone
`/mnt/storage/projects/free-sleep`, `main` clean and pushed.

## Verified on the Pod (192.168.2.229, Pod 3 A18)
- Free Sleep server + biometrics streamer survive reboot (persistent install
  on /persistent/tracks + lower-rootfs boot units).
- SSH key auth on port 8822 (keypair `/tmp/pod_free_sleep` on ai-server —
  move to ~/.ssh/; authorized_keys in lower rootfs).
- WAN blocked; LAN fine. Cover + temp control confirmed working.
- Atom S3 Lite console bridge at 192.168.2.193:2323 (serial over Wi-Fi).
- Disk: mmcblk0p8 filled once (build artifacts) — prune app/node_modules
  from tracks after app builds. 581M free as of 2026-12-30.

## Slices shipped
0–9: persistent install, auth (users/sessions, scrypt, Bearer, lockout),
     user mgmt, analytics core, insights UI, wrap-up email (SMTP live:
     notifications@arguello.email / @cardinale.email; recipients
     jazzy@arguello.email + anthony@cardinale.email), LLM insights via
     :7067 proxy + MCP (stdio + SSE farm mcpo.cardinale.email),
     PWA, biometrics (Sentry disabled by default; stream heartbeat).
10–13: interactive vitals chart, movement chart + score markers,
     scheduler per-day drafts + vibration ramp, SSH/WAN/persistence.
14: direct schedule chart editing (click add / drag retarget / right-click delete).
15: live vitals SSE + detail panes (trends, sparklines, session stats),
     presence pane, ambient pane, thermal (per-zone) pane.
Fixes: awake-in-bed detection (sustained piezo activity != sleep);
     stale health presentation (>12h -> warning) + clear-stale endpoint;
     eMMC Type B 0x0b = warning; loopback POST /api/services health webhook.
Nap mode (presence auto on/off, per side) + ambient_temps + bed_temps
pipelines built; deploy pending (migrations + stream restart).

## Sensor inventory (see docs/next-slices-plan.md)
Decoded: piezo, capsense, frz.temp (amb/hs/left/right), bedtemp
(per-zone), Franken DEVICE_STATUS (temps, secondsRemaining, waterLevel
boolean, priming, wifi, taps), presence.
Undecoded (only while cover active): raw.frz.health, raw.sens.health,
raw.log. NOT local: fan/pump/coolant — cloud-only.

## Next: Slice 16 — Autopilot I
Ambient compensation, water-low auto-prime, control-quality boost.

## Access notes
- Pod passwords set via chpasswd (in chat history; do not write here).
- Serial only via Atom bridge :2323 or FTDI on Calibox (192.168.2.127).
- Analytics config: /home/superuser/free-sleep-analytics/pod.cfg (mode 600).
