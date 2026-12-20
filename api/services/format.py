"""Human-readable formatting for server-generated sentences."""

from __future__ import annotations

from datetime import datetime


def fmt_count(n: int) -> str:
    return f"{n:,}"


def fmt_bytes(n: float) -> str:
    units = ("B", "KB", "MB", "GB", "TB")
    value = float(n)
    for unit in units:
        if value < 1000 or unit == units[-1]:
            if unit == "B" or value >= 10:
                return f"{value:.0f} {unit}"
            return f"{value:.1f} {unit}"
        value /= 1000
    return f"{value:.1f} TB"


def fmt_when(dt: datetime) -> str:
    return dt.strftime("%b %-d, %H:%M UTC")
