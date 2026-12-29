"""Sleep score v1 — transparent, deterministic, no ML.

Components (0-100 total):
  duration     40 pts — 7-9h ideal, linear falloff to 0 at <=3h or >=14h
  restlessness 25 pts — exits from bed + not-present intervals
  heart rate   20 pts — lower average HR is better (50-60 ideal)
  HRV          15 pts — higher average HRV is better (capped at 80)

Inputs are the last completed sleep period for one side plus vitals and
movement rows inside that window.
"""
from datetime import datetime, timezone


def _duration_points(hours: float) -> float:
    if 7.0 <= hours <= 9.0:
        return 40.0
    if hours < 7.0:
        return max(0.0, 40.0 * (hours - 3.0) / 4.0) if hours > 3.0 else 0.0
    return max(0.0, 40.0 * (14.0 - hours) / 5.0)


def _restlessness_points(exits: int, not_present_intervals: int) -> float:
    # 0 exits / 0 gaps = full marks; -5 per exit, -3 per gap, floor 0.
    return max(0.0, 25.0 - 5.0 * exits - 3.0 * not_present_intervals)


def _heart_rate_points(avg_hr: float | None) -> float:
    if avg_hr is None:
        return 10.0  # no data: neutral-ish, below full marks
    if 50 <= avg_hr <= 60:
        return 20.0
    if avg_hr < 50:
        return max(0.0, 20.0 * avg_hr / 50.0)
    return max(0.0, 20.0 * (90.0 - avg_hr) / 30.0)


def _hrv_points(avg_hrv: float | None) -> float:
    if avg_hrv is None:
        return 7.5
    return min(15.0, 15.0 * min(avg_hrv, 80.0) / 80.0)


def score_sleep_period(record: dict, vitals: list, movement: list) -> dict:
    """Score one sleep_records entry. `vitals`/`movement` rows must already
    be filtered to [entered_bed_at, left_bed_at]."""
    entered = datetime.fromisoformat(record["entered_bed_at"].replace("Z", "+00:00"))
    left = datetime.fromisoformat(record["left_bed_at"].replace("Z", "+00:00"))
    duration_h = (left - entered).total_seconds() / 3600.0

    valid_hr = [v["heart_rate"] for v in vitals if v.get("heart_rate") is not None]
    valid_hrv = [v["hrv"] for v in vitals if v.get("hrv") is not None]
    avg_hr = sum(valid_hr) / len(valid_hr) if valid_hr else None
    avg_hrv = sum(valid_hrv) / len(valid_hrv) if valid_hrv else None
    total_movement = sum(m.get("total_movement", 0) for m in movement)

    components = {
        "duration": round(_duration_points(duration_h), 1),
        "restlessness": round(_restlessness_points(
            record.get("times_exited_bed", 0),
            len(record.get("not_present_intervals", []))), 1),
        "heart_rate": round(_heart_rate_points(avg_hr), 1),
        "hrv": round(_hrv_points(avg_hrv), 1),
    }
    score = round(sum(components.values()), 1)
    return {
        "side": record["side"],
        "entered_bed_at": record["entered_bed_at"],
        "left_bed_at": record["left_bed_at"],
        "duration_hours": round(duration_h, 2),
        "times_exited_bed": record.get("times_exited_bed", 0),
        "not_present_intervals": len(record.get("not_present_intervals", [])),
        "avg_heart_rate": round(avg_hr, 1) if avg_hr is not None else None,
        "avg_hrv": round(avg_hrv, 1) if avg_hrv is not None else None,
        "total_movement": total_movement,
        "vitals_samples": len(vitals),
        "components": components,
        "score": score,
        "grade": "excellent" if score >= 85 else "good" if score >= 70
                 else "fair" if score >= 50 else "poor",
    }


def last_completed_period(records: list) -> dict | None:
    """The most recent period that has ended (left_bed_at <= now)."""
    now = datetime.now(timezone.utc)
    finished = [r for r in records
                if datetime.fromisoformat(r["left_bed_at"].replace("Z", "+00:00")) <= now]
    return finished[-1] if finished else None
