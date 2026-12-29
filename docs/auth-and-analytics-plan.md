# Free Sleep — Auth & Analytics Slice Plan

Owner: superuser (owner) + partner. Framework for additional users.
All work in a fork of `throwaway31265/free-sleep` (never push to upstream).
Server today has **no authentication** — every `/api` route is open.

## Design decisions

- **Users:** Prisma tables `User` (username, scrypt password hash, role:
  `owner` | `partner`) and `Session` (opaque token hash, expiry, userId).
- **Auth flow:** `POST /api/auth/login` → session token (returned once,
  stored hashed). Clients send `Authorization: Bearer <token>`.
  Middleware guards all `/api` routes except `/api/auth/*` and
  `/api/serverStatus` (read-only health, no secrets).
- **Roles:** `owner` = everything (users, services, updates, settings).
  `partner` = temperatures, schedules, alarms, metrics. Role check in
  middleware per route group.
- **Passwords:** scrypt (Node built-in `crypto`), never logged.
  Login rate-limited (5 attempts / 5 min / IP).
- **First run:** no users exist → setup screen creates the first `owner`
  account (one-time). After that, setup is closed.
- **Public access:** Cloudflare Tunnel from ai-server (.217) →
  `http://192.168.2.229:3000`, Cloudflare Access (SSO) in front.
  Pod stays WAN-blocked (step 19). No router port forwards.
- **Analytics/LLM:** nightly job on ai-server (local qwen, OpenAI-compatible
  API). Sources: Pod REST API + SQLite at
  `/persistent/free-sleep-data/free-sleep.db`. Data never leaves the LAN.
- **Morning wrap-up email (not text, not nightly):** sent each morning
  with the AI digest. Modeled on the nodes' email framework: visible
  `From` is a **no-reply address**; the **envelope sender (Return-Path)**
  is the real mailbox. Two endpoints, each serving emails from its own
  domain: envelope sender **`notifications@arguello.email`** and
  **`notifications@cardinale.email`**, visible From cosplaying as
  `no-reply@arguello.email` / `no-reply@cardinale.email`.
  Each user picks their endpoint in Settings; owner default =
  arguello.email. Register both accounts (SMTP config + TLS verify)
  before Slice 6.
- **Mobile:** PWA first (manifest + service worker), Capacitor later.

## Slices (each independently shippable + testable)

### Slice 0 — Fork + persistent installer
- Fork repo to owner's account; clone locally.
- `scripts/install-persistent.sh`: everything on `/persistent/tracks`
  (clone, Volta+Node 24, `npm install`, Prisma migrate, data dir,
  `dac_sock_path.txt`), writes boot units into the lower rootfs via
  U-Boot bash boot (bind-mount helper + service + wants symlinks),
  masks `dac`/`swupdate`/`vector`/`telegraf`/`defibrillator` in lower.
- Acceptance: clean reboot → HTTP 200, Franken connected, no manual steps.

### Slice 1 — Auth backend (API only)
- Prisma `User`/`Session` models + migration.
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- Auth middleware + role middleware; first-run setup endpoint.
- Acceptance: unauthenticated `/api/settings` → 401; owner login → 200;
  partner login → 403 on user/service routes.

### Slice 2 — Auth UI
- Login screen (shown when no token / 401), token in `localStorage`,
  logout in header. Axios interceptor adds Bearer header, redirects on 401.
- Acceptance: fresh browser → login → full UI; wrong password → error.

### Slice 3 — User management
- Owner-only `/api/users` CRUD (create, rename, reset password, delete,
  change role). UI: Settings → Users page.
- Acceptance: owner adds partner; partner logs in, controls temps,
  cannot open Users page or restart services.

### Slice 4 — Public access (infra)
- Cloudflare Tunnel on ai-server, hostname e.g. `pod.<domain>`,
  CF Access policy (allow owner + partner emails), TLS at edge.
- Verify Pod WAN still blocked from the Pod itself.
- Acceptance: `https://pod.<domain>` from phone on cellular → Access
  login → Free Sleep UI. LAN direct access still works.

### Slice 5 — Analytics core (server-side, no UI)
- Nightly job (ai-server, systemd timer): pulls `/api/metrics/*` +
  SQLite, computes sleep score v1 (duration, restlessness, HR/HRV
  stability), stores results in a local JSON/SQLite store.
- Acceptance: one night of data → a score + summary file written.

### Slice 6 — Insights UI + morning wrap-up email
- Dashboard card: last-night score, HR/HRV sparkline, temp-vs-sleep note.
- Morning wrap-up email (daily, ~07:00 local): score, key metrics, AI
  insight, anomalies. Envelope pattern: `From: no-reply@<domain>`,
  `Return-Path` = real mailbox, per-user endpoint/domain selection.
  Sent via ai-server SMTP (not from the Pod — Pod WAN stays blocked).
- Acceptance: after a night, wrap-up email arrives in owner + partner
  inboxes and UI shows the score.

### Slice 7 — LLM integration + MCP
- qwen (ai-server) analyzes the night's data → natural-language insight
  stored and shown in UI.
- MCP server exposing Pod tools (`get_sleep`, `set_temperature`, …) for
  pi agents.
- Acceptance: ask an agent "how did I sleep?" → grounded answer from
  real Pod data.

### Slice 8 — PWA
- Web manifest, icons, service worker (shell cache only — API stays live).
- Acceptance: "Add to Home Screen" works on Android + iOS.

### Slice 9 — Biometrics validation
- Validate HRV/breathing against a reference (watch) over N nights;
  fix or flag accuracy in the UI. Heart rate already validated.
- Acceptance: documented error rates per metric.

## Out of scope for now
- Native Android app (Capacitor after Slice 8, if wanted).
- Multi-Pod support (single `dac.sock` assumption).
- Upstream PRs (fork is the intended path per CONTRIBUTING.md).
