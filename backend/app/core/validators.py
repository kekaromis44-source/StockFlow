from __future__ import annotations

from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def normalize_email(value: str) -> str:
    return value.strip().lower()


def normalize_currency(value: str) -> str:
    cleaned = value.strip().upper()
    if len(cleaned) != 3 or not cleaned.isalpha():
        raise ValueError("Currency must be a 3-letter ISO code")
    return cleaned


def validate_timezone_name(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Timezone must not be blank")
    try:
        ZoneInfo(cleaned)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError("Unknown timezone") from exc
    return cleaned


def escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
