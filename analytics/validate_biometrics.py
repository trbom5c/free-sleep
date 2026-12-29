#!/usr/bin/env python3
"""Biometrics validation: sanity-check vitals from the Pod API.

Runs against the analytics service account. Flags out-of-range
heart rate, HRV, and breathing rate, and reports coverage per side.
Exit code 1 if any hard failure (no data / >5% out-of-range).
"""
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pod_client

RANGES = {
    "heart_rate": (40, 100),
    "hrv": (10, 200),
    "breathing_rate": (8, 25),
}


def validate(side: str, days: int) -> dict:
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=days)
    token = pod_client.login()
    rows = pod_client.get_vitals(
        token, side, int(start.timestamp()), int(end.timestamp()))
    result = {"side": side, "samples": len(rows), "issues": []}
    if not rows:
        result["issues"].append("no vitals in window")
        return result
    for field, (lo, hi) in RANGES.items():
        values = [r[field] for r in rows if r.get(field) is not None]
        if not values:
            result["issues"].append(f"no {field} values")
            continue
        bad = sum(1 for v in values if v < lo or v > hi)
        result[field] = {
            "n": len(values), "min": min(values), "max": max(values),
            "avg": round(sum(values) / len(values), 1), "out_of_range": bad,
        }
        if bad > len(values) * 0.05:
            result["issues"].append(
                f"{field}: {bad}/{len(values)} out of [{lo}, {hi}]")
    return result


def main() -> int:
    days = int(os.environ.get("VALIDATE_DAYS", "7"))
    failed = False
    for side in ("left", "right"):
        result = validate(side, days)
        print(result)
        failed = failed or bool(result["issues"])
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
