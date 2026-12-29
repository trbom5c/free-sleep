"""Morning wrap-up email.

Envelope pattern (nodes' framework): the visible From is a no-reply
address; the envelope sender (Return-Path / SMTP MAIL FROM) is the real
mailbox (notifications@<domain>). Two endpoints, each on its own domain:

  arguello  -> notifications@arguello.email   From: no-reply@arguello.email
  cardinale -> notifications@cardinale.email  From: no-reply@cardinale.email

Configuration (pod.cfg):
  SMTP_<ENDPOINT>_HOST, SMTP_<ENDPOINT>_PORT, SMTP_<ENDPOINT>_USER,
  SMTP_<ENDPOINT>_PASS, SMTP_<ENDPOINT>_TLS (starttls|implicit|none)

If SMTP_* is unconfigured, compose() still works and send() is a no-op
that logs the would-be message (dry run).
"""
import os
import smtplib
from email.message import EmailMessage
from email.utils import formataddr

ENDPOINTS = {
    "arguello": ("arguello.email", "notifications@arguello.email", "no-reply@arguello.email"),
    "cardinale": ("cardinale.email", "notifications@cardinale.email", "no-reply@cardinale.email"),
}


def _smtp_config(endpoint: str):
    prefix = f"SMTP_{endpoint.upper()}_"
    host = os.environ.get(prefix + "HOST")
    if not host:
        return None
    return {
        "host": host,
        "port": int(os.environ.get(prefix + "PORT", "587")),
        "user": os.environ.get(prefix + "USER", ""),
        "password": os.environ.get(prefix + "PASS", ""),
        "tls": os.environ.get(prefix + "TLS", "starttls"),
    }


def compose(report: dict) -> tuple[str, str]:
    """Return (subject, plain-text body) for the morning wrap-up."""
    date = report.get("reportDate") or report.get("generated_at", "")[:10]
    lines = [f"Good morning — Free Sleep wrap-up for {date}", ""]
    for side in ("left", "right"):
        result = report.get("sides", {}).get(side, {})
        if "score" in result:
            lines.append(
                f"{side.capitalize()}: score {result['score']} ({result['grade']}) — "
                f"{result['duration_hours']}h, avg HR {result['avg_heart_rate']}, "
                f"HRV {result['avg_hrv']}, {result['times_exited_bed']} exits"
            )
            comp = result.get("components", {})
            if comp:
                lines.append("  " + ", ".join(f"{k} {v}" for k, v in comp.items()))
        else:
            lines.append(f"{side.capitalize()}: no completed sleep period recorded")
    lines.append("")
    lines.append("— Free Sleep (automated, do not reply)")
    return f"Sleep wrap-up — {date}", "\n".join(lines)


def send(endpoint: str, to: str, subject: str, body: str) -> bool:
    """Send one wrap-up email. Returns True if actually sent."""
    if endpoint not in ENDPOINTS:
        print(f"[email] unknown endpoint {endpoint!r}; skipping")
        return False
    domain, envelope_from, visible_from = ENDPOINTS[endpoint]
    config = _smtp_config(endpoint)
    if config is None:
        print(f"[email][dry-run] would send via {domain} to {to}: {subject}\n{body}")
        return False
    message = EmailMessage()
    message["From"] = formataddr(("Free Sleep", visible_from))
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    if config["tls"] == "implicit":
        smtp = smtplib.SMTP_SSL(config["host"], config["port"], timeout=30)
    else:
        smtp = smtplib.SMTP(config["host"], config["port"], timeout=30)
        if config["tls"] == "starttls":
            smtp.starttls()
    with smtp:
        if config["user"]:
            smtp.login(config["user"], config["password"])
        smtp.sendmail(envelope_from, [to], message.as_string())
    print(f"[email] sent via {domain} to {to}")
    return True
