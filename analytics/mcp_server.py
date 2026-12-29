#!/usr/bin/env python3
"""Free Sleep MCP server (stdio).

Read-only tools for pi agents: latest analytics report, history,
sleep records, vitals, and movement — all via the Pod API with the
analytics service account. Register in mcp.json as a stdio server.
"""
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pod_client
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("free-sleep")


def _token():
    return pod_client.login()


@mcp.tool()
def get_latest_analytics() -> str:
    """Return the most recent nightly analytics report (sleep scores)."""
    token = _token()
    try:
        return pod_client._request("/api/analytics/latest", token)
    except pod_client.PodError as exc:
        return f"error: {exc}"


@mcp.tool()
def get_analytics_history(days: int = 14) -> str:
    """Return up to `days` of nightly analytics reports, newest first."""
    token = _token()
    try:
        return pod_client._request(f"/api/analytics/history?limit={days}", token)
    except pod_client.PodError as exc:
        return f"error: {exc}"


@mcp.tool()
def get_sleep_records(side: str, days: int = 7) -> str:
    """Sleep periods for a side ('left' or 'right') over the last `days` days."""
    if side not in ("left", "right"):
        return "error: side must be 'left' or 'right'"
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=days)
    token = _token()
    try:
        return pod_client.get_sleep(token, side, start.isoformat(), end.isoformat())
    except pod_client.PodError as exc:
        return f"error: {exc}"


@mcp.tool()
def get_vitals_summary(side: str, days: int = 1) -> str:
    """Average heart rate and HRV for a side over the last `days` days."""
    if side not in ("left", "right"):
        return "error: side must be 'left' or 'right'"
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=days)
    token = _token()
    try:
        rows = pod_client.get_vitals(token, side, int(start.timestamp()), int(end.timestamp()))
        hrs = [r["heart_rate"] for r in rows if r.get("heart_rate") is not None]
        hrvs = [r["hrv"] for r in rows if r.get("hrv") is not None]
        return {
            "side": side,
            "samples": len(rows),
            "avg_heart_rate": round(sum(hrs) / len(hrs), 1) if hrs else None,
            "avg_hrv": round(sum(hrvs) / len(hrvs), 1) if hrvs else None,
        }
    except pod_client.PodError as exc:
        return f"error: {exc}"


if __name__ == "__main__":
    mcp.run()
