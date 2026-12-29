"""LLM insight generation via the local qwen (OpenAI-compatible API).

Reads a nightly report, asks qwen-zoom for a short, grounded summary,
and returns the text. Fails soft (returns None) so the nightly job
never blocks on the model.
"""
import json
import os
import urllib.request
import urllib.error

# Telemetry dashboard proxy on :7067 (bearer required). Falls back to
# the direct llm-router on :11437 when LLM_URL is overridden.
LLM_URL = os.environ.get("LLM_URL", "http://localhost:7067/api/v1/chat/completions")
LLM_MODEL = os.environ.get("LLM_MODEL", "qwen-zoom")
LLM_API_KEY = os.environ.get("LLM_API_KEY", "")

SYSTEM_PROMPT = """You are a sleep data summarizer for a home Eight Sleep Pod.
Given a nightly sleep analytics report (JSON), write a short morning
briefing: 3-5 sentences, plain language, grounded ONLY in the numbers
provided. Note what went well, one thing to watch, and one small
actionable suggestion (e.g. temperature or schedule). Do not give
medical advice or diagnose anything. Do not invent data."""


def generate_insight(report: dict) -> str | None:
    try:
        payload = {
            "model": LLM_MODEL,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": json.dumps(report, indent=2)},
            ],
            "max_tokens": 400,
            "reasoning_effort": "low",
            "temperature": 0.4,
        }
        headers = {"Content-Type": "application/json"}
        if LLM_API_KEY:
            headers["Authorization"] = f"Bearer {LLM_API_KEY}"
        req = urllib.request.Request(
            LLM_URL, data=json.dumps(payload).encode(), headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode())
        content = data["choices"][0]["message"].get("content")
        return content.strip() if content else None
    except (urllib.error.URLError, KeyError, IndexError, ValueError) as exc:
        print(f"WARNING: LLM insight failed: {exc}")
        return None
