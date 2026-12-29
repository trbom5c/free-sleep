#!/usr/bin/env python3
"""Nightly Free Sleep analytics.

For each side, scores the last completed sleep period and writes a JSON
report to analytics/output/<date>.json. Designed to run from a systemd
timer at ~06:30 local time. Environment: POD_URL, POD_USER, POD_PASS
(see analytics/pod.env.example).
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


def _epoch(iso: str) -> int:
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp())


def main() -> int:
    token = pod_client.login()
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=LOOKBACK_DAYS)
    start_iso, end_iso = start.isoformat(), end.isoformat()
    start_epoch, end_epoch = int(start.timestamp()), int(end.timestamp())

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
        vitals = [v for v in pod_client.get_vitals(
            token, side, _epoch(period["entered_bed_at"]), _epoch(period["left_bed_at"]))]
        movement = pod_client.get_movement(
            token, side, _epoch(period["entered_bed_at"]), _epoch(period["left_bed_at"]))
        report["sides"][side] = score_sleep_period(period, vitals, movement)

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
