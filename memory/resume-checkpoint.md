# Free Sleep — Resume Checkpoint
Date: 2026-12-28/29 (Pod clock ahead by a day; use ai-server date)

## Goal
Install Free Sleep on the owner's own Eight Sleep Pod 3, validate it, then
fork it for enhancements / a possible Android app with local AI.

## Device / access
- Pod 3 (A18), FCC ID `2AYXT61100001` (no-SD-card variant). Stock Eight Sleep
  before install. Serial access via FTDI FT232RL (3.3V) soldered TX/RX/GND to
  `J7` (Pin #1 GND, #6 RX, #8 TX — verified by continuity + U-Boot banner).
- Bench: Calibox = Kali ARM Pi at `192.168.2.127` (SSH `superuser`, key auth
  from ai-server `.217`). FTDI enumerates as `/dev/ttyUSB0` at 921600.
- Pod Wi-Fi: `car-gue-iot`, IP `192.168.2.229/24`. Root + `rewt` passwords
  were set during install (in owner's password manager / chat history —
  do NOT write them here).
- Free Sleep repo cloned at `/mnt/storage/projects/free-sleep` from
  `throwaway31265/free-sleep`, `main` @ `c6235c0`.

## Done (verified)
- Teardown, JTAG boot interrupt, `current_slot=a`, bash boot, mounts rw.
- Passwords set (root login verified over serial).
- Update services disabled + masked (`swupdate`, `dac`, etc.).
- Wi-Fi configured and reconnects after reboot.
- Server was running: HTTP 200 at `http://192.168.2.229:3000/`,
  FrankenServer started, jobs scheduled, Prisma migrations applied.
- Node 24.11.0 via Volta worked only after pruning `include/` (64M headers)
  from the 259M Node distribution — full tools cannot fit the 200M overlay.
- `node_modules` worked only via bind mount to real disk:
  `/persistent/tracks/free-sleep-node_modules` (mmcblk0p8, direct mount).
  Symlink to `/persistent` does NOT work (npm replaces it; `/persistent`
  itself is also RAM-overlay-backed).

## PERSISTENCE — SOLVED (2026-12-29)
- `/home` and `/etc` are on a **200M RAM overlay** and are LOST on reboot,
  clean or hard. Only `/persistent/tracks` (direct mmcblk0p8 mount) and a
  hardcoded file list in `eight-ram-overlay-sync` (Wi-Fi `system-connections`,
  etc.) survive. `/persistent` upper is RAM too — `free-sleep-data` there
  was lost on reboot; only tracks persists fully.
- No boot hook exists in firmware. Boot units were written into the lower
  rootfs (`mmcblk0p5`) via U-Boot `init=/bin/bash` (kernel refuses a second
  `rw` mount of the rootfs under the overlay). Slot B is NOT patched.
- Persistent install (validated: HTTP 200 + both services `active` after
  a normal reboot):
  - Content on `/persistent/tracks`: `free-sleep/` (tarball @ c6235c0),
    `volta/` (full Volta + Node 24.11.0, no pruning needed on 2G disk),
    `free-sleep-data/` (DB migrated), `boot-staging/` (source of units).
  - `/usr/local/bin/free-sleep-boot.sh` + `free-sleep-boot.service` +
    `free-sleep.service` in lower `/etc/systemd/system`, enabled via
    `multi-user.target.wants/` symlinks. Boot script bind-mounts the
    three tracks dirs to `/home/dac/free-sleep`, `/home/dac/.volta`,
    `/persistent/free-sleep-data`.
  - Repo copies staged in `scripts/persistent/` (boot script + units).
- Do NOT run `fs-update` / upstream `install.sh` — it would install into
  volatile `/home`. Future updates must go through the persistent layout.

## FINAL STATE (2026-12-29) — reboot-proof install validated
- `dac.service`, `swupdate`, `swupdate.socket`, `swupdate-progress`,
  `vector`, `telegraf`, `defibrillator` masked in the LOWER rootfs
  (symlinks -> /dev/null, written via U-Boot bash boot). `frank.service`
  runs the hardware client; Free Sleep owns `dac.sock`.
- `free-sleep-boot.sh` (lower) bind-mounts tracks dirs AND starts
  `wifi-watchdog.sh` (tracks, reconnects wlan0 every 20s when down).
- Wi-Fi: static `192.168.2.229/24` (DHCPv4 leases time out at -73 dBm
  upstairs). DHCPv6 works. Atom console is the reliable management path.
- `dac_sock_path.txt` = `/persistent/deviceinfo/dac.sock` in data dir.
- Atom S3 Lite console bridge (`atom-console/`): STA on `car-gue-iot`,
  web terminal `http://<ip>/` (WebSocket :81), raw TCP :2323, ArduinoOTA
  :3232 (password in gitignored `ota_config.h`), `/debug` proxy to Pod
  `/api/serverStatus`. LEDs on GPIO35. Current Atom IP: 192.168.2.193
  (DHCP — may change). Grove: Black=GND->Pin1, White/G1=GPIO1 TX->Pin6,
  Yellow/G2=GPIO2 RX->Pin8, Red=5V DO NOT CONNECT.
- Validated after clean reboot: both services active, Franken messages
  flowing, watchdog running, HTTP 200 (slow at weak signal).

## NEXT PHASE — Auth + analytics (owner-approved 2026-12-29)
- Users: owner (superuser) + partner. Framework for additional users.
- Roles: owner = full (users, services, updates); partner = temps,
  schedules, alarms (no user mgmt, no service controls).
- Plan: `docs/auth-and-analytics-plan.md` (vertical slices 0-9).
- Server has NO auth today (all /api routes open). Public exposure only
  via Cloudflare Tunnel from ai-server .217 + CF Access; Pod stays
  WAN-blocked (step 19).
- Analytics/LLM: nightly job on ai-server (local qwen), SQLite + REST
  API as sources, MCP server for agents. Data never leaves LAN.

## Remaining steps (in order)
1. Slice 0: fork repo, persistent-install installer.
2. Slice 1-3: token auth backend + login UI + user management.
3. Slice 4: Cloudflare Tunnel + CF Access.
4. Slices 5-9: analytics, insights, LLM/MCP, PWA, biometrics validation.
5. Step 18: `setup_ssh.sh` (key auth on port 8822; password auth denied).
6. Step 19: block WAN internet access.

## Known issues
- Upstairs Wi-Fi is weak (-73 to -76 dBm): association fails often,
  HTTP is slow/flaky. Watchdog reconnects; Atom console (UART) is
  unaffected. Real fix is signal (AP placement / closer access point).
- Gestures: Pod 3 cover has no tap/gesture sensor hardware — Free Sleep
  gates on coverVersion != Pod3. Nothing to activate.
- OTA via espota.py sometimes breaks the pipe on first attempt; retry
  works (device reboots with new firmware).

## Cautions
- Never paste Pod root/rewt or Wi-Fi passwords into docs/memory.
- Serial: FTDI only on `/dev/ttyUSB0` via Calibox; one session at a time
  (minicom vs pyserial conflict). Damage-control hooks block some
  `bash` calls containing `reboot`/`*.key`/`shutdown` — use user-run
  minicom commands for those, don't evade the hook.
- User is at the bench (minicom on Calibox); agent works from ai-server.
