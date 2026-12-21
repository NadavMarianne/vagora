"""Small helpers for a push's details: the extra line shown when it's expanded on the phone
(decision 0035), like "50 stars. Due Friday at 18:00." Times are in the market's time zone."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from app.models import Market


def coins(market: Market, amount: int) -> str:
    """An amount in the market's currency, like "1,000 stars"."""
    return f"{amount:,} {market.currency_name}"


def when(market: Market, moment: datetime, now: datetime | None = None) -> str:
    """A moment as people say it: "today at 18:00", "tomorrow at 9:30", "Friday at 18:00",
    or "2 Jan at 18:00" when it's further away (or already past)."""
    zone = ZoneInfo(market.time_zone)
    local = moment.astimezone(zone)
    days = (local.date() - (now or datetime.now(UTC)).astimezone(zone).date()).days
    time = f"{local.hour}:{local.minute:02}"
    if days == 0:
        return f"today at {time}"
    if days == 1:
        return f"tomorrow at {time}"
    if 1 < days < 7:
        return f"{local:%A} at {time}"
    return f"{local.day} {local:%b} at {time}"


def span(seconds: int) -> str:
    """A length of time, like "2 days", "5 hours" or "30 minutes" (rounded down)."""
    for size, name in ((86400, "day"), (3600, "hour"), (60, "minute")):
        if seconds >= size:
            count = seconds // size
            return f"{count} {name}{'' if count == 1 else 's'}"
    return "less than a minute"
