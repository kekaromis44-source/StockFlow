from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo


def today_in_timezone(tz_name: str) -> date:
    return datetime.now(ZoneInfo(tz_name)).date()


def local_day_start_utc(tz_name: str, day: date) -> datetime:
    tz = ZoneInfo(tz_name)
    return datetime.combine(day, time.min, tzinfo=tz).astimezone(UTC)


def local_date_range_to_utc(
    tz_name: str,
    date_from: date | None,
    date_to: date | None,
) -> tuple[datetime | None, datetime | None]:
    start = local_day_start_utc(tz_name, date_from) if date_from is not None else None
    end = local_day_start_utc(tz_name, date_to + timedelta(days=1)) if date_to is not None else None
    return start, end
