"""Pod API client for Free Sleep analytics.

Logs in once per run (username/password from environment), then fetches
metrics with a Bearer token. No third-party dependencies.
"""
import json
import os
from datetime import datetime, timezone
import urllib.parse
import urllib.request
import urllib.error

# Fallback config file (ai-server analytics/pod.cfg, mode 600).
_cfg_path = os.path.expanduser("~/free-sleep-analytics/pod.cfg")
if os.path.exists(_cfg_path):
    for _line in open(_cfg_path):
        _line = _line.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k, _v)

POD_URL = os.environ.get("POD_URL", "http://192.168.2.229:3000")
POD_USER = os.environ.get("POD_USER", "")
POD_PASS = os.environ.get("POD_PASS", "")


class PodError(RuntimeError):
    pass


def _request(path, token=None, method="GET", body=None):
    url = POD_URL.rstrip("/") + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="replace")[:200]
        raise PodError(f"{method} {path} -> {exc.code}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise PodError(f"{method} {path} -> connection error: {exc.reason}") from exc


def login():
    if not POD_USER or not POD_PASS:
        raise PodError("POD_USER / POD_PASS not set in environment")
    return _request("/api/auth/login", method="POST",
                    body={"username": POD_USER, "password": POD_PASS})["token"]


def _q(**params):
    return urllib.parse.urlencode(params)


def get_sleep(token, side, start_iso, end_iso):
    return _request(
        f"/api/metrics/sleep?{_q(side=side, startTime=start_iso, endTime=end_iso)}", token)


def get_vitals(token, side, start, end):
    # Server parses startTime/endTime with moment() — send ISO strings.
    if isinstance(start, (int, float)):
        start = datetime.fromtimestamp(start, tz=timezone.utc).isoformat()
    if isinstance(end, (int, float)):
        end = datetime.fromtimestamp(end, tz=timezone.utc).isoformat()
    return _request(
        f"/api/metrics/vitals?{_q(side=side, startTime=start, endTime=end)}", token)


def get_movement(token, side, start_epoch, end_epoch):
    return _request(
        f"/api/metrics/movement?{_q(side=side, startTime=start_epoch, endTime=end_epoch)}", token)
