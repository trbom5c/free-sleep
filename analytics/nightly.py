#!/usr/bin/env python3
"""Occupancy-driven Free Sleep analytics.

Runs on a 15-minute timer but only scores a side when:
  - a completed sleep period exists that hasn't been processed yet,
  - the side's presence is currently clear (nobody in bed), and
  - at least 30 minutes have passed since they left the bed.
This is a "soft" schedule: power-off / occupancy drives it, not the clock.
Environment: POD_URL, POD_USER, POD_PASS (see analytics/pod.env.example).
"""
import json
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import emailer
import llm_insight
import pod_client
from sleep_score import last_completed_period, score_sleep_period

OUT_DIR = os.environ.get("ANALYTICS_OUT_DIR", os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "output"))
SIDES = ("left", "right")
LOOKBACK_DAYS = 3
SETTLE_MINUTES = 30
STATE_FILE = os.path.join(OUT_DIR, ".processed.json")


def _epoch(iso: str) -> int:
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp())


def _load_state() -> dict:
    try:
        with open(STATE_FILE) as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def _save_state(state: dict) -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(STATE_FILE, "w") as fh:
        json.dump(state, fh, indent=2)


def _ready(token: str, side: str, period: dict) -> bool:
    """Sleep is over for this side: presence clear and 30 min settled."""
    try:
        presence = pod_client._request("/api/metrics/presence", token)
        if isinstance(presence, dict) and presence.get(side, {}).get("present"):
            return False
    except pod_client.PodError:
        pass  # presence unknown: fall back to the settle timer only
    return (datetime.now(timezone.utc) - datetime.fromisoformat(
        period["left_bed_at"].replace("Z", "+00:00"))).total_seconds() >= SETTLE_MINUTES * 60


def main() -> int:
    token = pod_client.login()
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=LOOKBACK_DAYS)
    start_iso, end_iso = start.isoformat(), end.isoformat()

    state = _load_state()
    report = {
        "generated_at": end.isoformat(),
        "pod_url": pod_client.POD_URL,
        "sides": {},
    }
    for side in SIDES:
        records = pod_client.get_sleep(token, side, start_iso, end_iso)
        period = last_completed_period(records)
        if period is None:
            report["sides"][side] = {"status": "no_completed_period"}
            continue
        # Skip already-processed periods and still-occupied sides.
        if state.get(side) == period["entered_bed_at"] or not _ready(token, side, period):
            print(f"{side}: period {period['entered_bed_at']} not ready (processed or occupied)")
            continue
        vitals = [v for v in pod_client.get_vitals(
            token, side, _epoch(period["entered_bed_at"]), _epoch(period["left_bed_at"]))]
        movement = pod_client.get_movement(
            token, side, _epoch(period["entered_bed_at"]), _epoch(period["left_bed_at"]))
        report["sides"][side] = score_sleep_period(period, vitals, movement)
        state[side] = period["entered_bed_at"]

    if not any("score" in r for r in report["sides"].values()):
        print("No new completed periods — nothing to score.")
        return 0
    _save_state(state)

    # LLM insight (best-effort; never blocks the report).
    if any("score" in r for r in report["sides"].values()):
        report["insight"] = llm_insight.generate_insight(report)

    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, f"{end.strftime('%Y-%m-%d')}.json")
    with open(path, "w") as fh:
        json.dump(report, fh, indent=2)
    print(f"Wrote {path}")

    # Push to the Pod so the Insights UI can show it.
    report["reportDate"] = end.strftime("%Y-%m-%d")
    try:
        pod_client._request("/api/analytics/report", token, method="POST",
                            body={"reportDate": report["reportDate"], "payload": report})
        print("Pushed report to Pod")
    except pod_client.PodError as exc:
        print(f"WARNING: could not push report to Pod: {exc}")

    # Morning wrap-up email (dry-run until SMTP_* is configured).
    subject, body = emailer.compose(report)
    if report.get("insight"):
        body += "\n\nAI insight:\n" + report["insight"]
    for recipient in os.environ.get("WRAPUP_RECIPIENTS", "").split(","):
        recipient = recipient.strip()
        if not recipient:
            continue
        address, _, endpoint = recipient.partition(":")
        emailer.send(endpoint or "arguello", address, subject, body)
    for side, result in report["sides"].items():
        if "score" in result:
            print(f"  {side}: {result['score']} ({result['grade']}) "
                  f"{result['duration_hours']}h, HR {result['avg_heart_rate']}, "
                  f"HRV {result['avg_hrv']}")
        else:
            print(f"  {side}: {result}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
