"""Allowances: scheduled coins for members, paid by catching up (see decision 0017).

A market can have any number of allowances, each with its own name, amount, and schedule
(hourly, daily, weekly, monthly, yearly, or on specific dates and times). Each goes to
everyone or only to chosen members, and can be valid only within some ranges of time (decided
2026-11-27 and 2026-12-05). Nothing runs on a timer. Whenever a market is used, every member gets the payouts
that came due since they were last paid, each dated with its scheduled time and named after its
allowance.
"""

import calendar
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal, Self
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import select, update
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from app import ledger
from app.models import Allowance, EntryKind, Market, Membership

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

# "HH:MM" on a 24-hour clock, in the market's time zone.
ClockTime = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]
Weekday = Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
DayOfMonth = Annotated[int, Field(ge=1, le=31)]
MinuteOfHour = Annotated[int, Field(ge=0, le=59)]
# "MM-DD": a day of the year, for yearly allowances.
DayOfYear = Annotated[str, StringConstraints(pattern=r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")]
# "YYYY-MM-DDTHH:MM": a date and time in the market's time zone.
Moment = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$")]
AllowanceName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
]
# Whole coins, at least 1. The upper limit keeps totals far from the database's number limits.
AllowanceAmount = Annotated[int, Field(ge=1, le=1_000_000_000)]


def real_moment(text: str) -> datetime:
    """A "YYYY-MM-DDTHH:MM" date and time (without a time zone), or a clear error."""
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        raise ValueError(f"{text[:10]} isn't a real date.") from None


class AllowanceSchedule(BaseModel):
    """When an allowance is paid. Times are in the market's time zone."""

    frequency: Literal["hourly", "daily", "weekly", "monthly", "yearly", "specific"]
    # Hourly only: the minutes past each hour it's paid, like [0, 30].
    minutes: list[MinuteOfHour] = Field(default=[], max_length=60)
    # Daily, weekly, monthly and yearly: the times of day it's paid.
    times: list[ClockTime] = Field(default=[], max_length=24)
    # Weekly only: which days of the week.
    weekdays: list[Weekday] = []
    # Monthly only: which dates. A date a month doesn't have (like the 31st) means its last day.
    days: list[DayOfMonth] = []
    # Yearly only: which days of the year, like "12-11". February 29th means the 28th in other
    # years.
    dates: list[DayOfYear] = []
    # Specific only: each date and time it's paid.
    moments: list[Moment] = Field(default=[], max_length=100)

    @model_validator(mode="after")
    def fits_frequency(self) -> Self:
        specific = self.frequency == "specific"
        hourly = self.frequency == "hourly"
        if specific and not self.moments:
            raise ValueError("Add at least one date and time.")
        if hourly and not self.minutes:
            raise ValueError("Pick at least one minute past the hour.")
        if not (specific or hourly) and not self.times:
            raise ValueError("Add at least one time.")
        if self.frequency == "weekly" and not self.weekdays:
            raise ValueError("A weekly allowance needs at least one weekday.")
        if self.frequency == "monthly" and not self.days:
            raise ValueError("A monthly allowance needs at least one date.")
        if self.frequency == "yearly":
            if not self.dates:
                raise ValueError("A yearly allowance needs at least one date.")
            for day in self.dates:
                # A real day of the year (checked in a leap year, so February 29th counts).
                real_moment(f"2024-{day}T00:00")
        for moment in self.moments:
            real_moment(moment)
        # Keep only what this frequency uses, sorted and without repeats.
        self.minutes = sorted(set(self.minutes)) if hourly else []
        self.times = [] if specific or hourly else sorted(set(self.times))
        self.weekdays = (
            sorted(set(self.weekdays), key=WEEKDAYS.index) if self.frequency == "weekly" else []
        )
        self.days = sorted(set(self.days)) if self.frequency == "monthly" else []
        self.dates = sorted(set(self.dates)) if self.frequency == "yearly" else []
        self.moments = sorted(set(self.moments)) if specific else []
        return self


class ValidityRange(BaseModel):
    """A range of time an allowance is valid in, both ends included, in the market's time zone.
    A missing start means since always, and a missing end means forever."""

    start: Moment | None = None
    end: Moment | None = None

    @model_validator(mode="after")
    def in_order(self) -> Self:
        start = real_moment(self.start) if self.start else None
        end = real_moment(self.end) if self.end else None
        if start and end and end < start:
            raise ValueError("A validity range can't end before it starts.")
        return self


class AllowanceIn(BaseModel):
    """An allowance as the app sends it. Without an `id` it's a new one."""

    id: int | None = None
    name: AllowanceName
    amount: AllowanceAmount
    enabled: bool = True
    schedule: AllowanceSchedule
    # Who gets it, by username. None means everyone, including people who join later.
    recipients: list[str] | None = Field(default=None, min_length=1)
    # When it's valid. Empty means always: by default an allowance starts now and never ends.
    periods: list[ValidityRange] = Field(default=[], max_length=20)


class AllowanceView(BaseModel):
    id: int
    name: str
    amount: int
    enabled: bool
    schedule: AllowanceSchedule
    recipients: list[str] | None
    periods: list[ValidityRange]
    # It won't pay anymore: its validity ranges are over, or its specific times have passed.
    ended: bool


def allowance_view(allowance: Allowance) -> AllowanceView:
    market = allowance.market
    names = {m.user_id: m.user.username for m in market.memberships}
    return AllowanceView(
        id=allowance.id,
        name=allowance.name,
        amount=allowance.amount,
        enabled=allowance.enabled,
        schedule=AllowanceSchedule(**allowance.schedule),
        recipients=(
            None
            if allowance.recipients is None
            else [names[i] for i in allowance.recipients if i in names]
        ),
        periods=[ValidityRange(**p) for p in allowance.periods],
        ended=has_ended(allowance, market.time_zone),
    )


def local(moment: str, zone: ZoneInfo) -> datetime:
    """A stored "YYYY-MM-DDTHH:MM" as a moment in the market's time zone."""
    return datetime.fromisoformat(moment).replace(tzinfo=zone)


def in_periods(moment: datetime, periods: list[dict], zone: ZoneInfo) -> bool:
    """Whether a moment falls within any of the ranges. No ranges means always."""
    if not periods:
        return True
    return any(
        (p.get("start") is None or local(p["start"], zone) <= moment)
        and (p.get("end") is None or moment <= local(p["end"], zone))
        for p in periods
    )


def has_ended(allowance: Allowance, time_zone: str) -> bool:
    """Whether an allowance won't pay anymore. It isn't deleted: changing it starts it again."""
    zone = ZoneInfo(time_zone)
    now = datetime.now(UTC)
    periods = allowance.periods or []
    if allowance.schedule["frequency"] == "specific":
        return not any(
            moment > now and in_periods(moment, periods, zone)
            for moment in (local(m, zone) for m in allowance.schedule.get("moments", []))
        )
    return bool(periods) and all(
        p.get("end") is not None and local(p["end"], zone) < now for p in periods
    )


class UnknownAllowance(ValueError):
    """The app referred to an allowance this market doesn't have."""


def is_payday(schedule: dict, day: date) -> bool:
    frequency = schedule["frequency"]
    if frequency in ("hourly", "daily"):
        return True
    if frequency == "weekly":
        return WEEKDAYS[day.weekday()] in schedule["weekdays"]
    if frequency == "yearly":
        dates = schedule.get("dates", [])
        if day.strftime("%m-%d") in dates:
            return True
        # February 29th, in a year without one, means the 28th.
        leap_day = day.month == 2 and day.day == 28 and not calendar.isleap(day.year)
        return leap_day and "02-29" in dates
    last_day = calendar.monthrange(day.year, day.month)[1]
    if day.day in schedule["days"]:
        return True
    return day.day == last_day and any(d > last_day for d in schedule["days"])


def payout_times(
    schedule: dict,
    time_zone: str,
    after: datetime,
    until: datetime,
    periods: list[dict] | None = None,
) -> list[datetime]:
    """Every scheduled payout after `after` and up to and including `until`, in UTC, that falls
    within the validity ranges (when there are any)."""
    zone = ZoneInfo(time_zone)
    periods = periods or []
    found = set()
    if schedule["frequency"] == "specific":
        candidates = [local(m, zone) for m in schedule.get("moments", [])]
    else:
        if schedule["frequency"] == "hourly":
            clock_times = [time(h, m) for h in range(24) for m in schedule.get("minutes", [])]
        else:
            clock_times = [time.fromisoformat(t) for t in schedule["times"]]
        day = after.astimezone(zone).date()
        last = until.astimezone(zone).date()
        # Skip days outside every range, so a range far in the future doesn't cost a long walk.
        if periods and all(p.get("start") for p in periods):
            day = max(day, min(local(p["start"], zone).date() for p in periods))
        if periods and all(p.get("end") for p in periods):
            last = min(last, max(local(p["end"], zone).date() for p in periods))
        candidates = []
        while day <= last:
            if is_payday(schedule, day):
                candidates += [datetime.combine(day, t, tzinfo=zone) for t in clock_times]
            day += timedelta(days=1)
    for moment in candidates:
        moment = moment.astimezone(UTC)
        if after < moment <= until and in_periods(moment, periods, zone):
            found.add(moment)
    return sorted(found)


def pay_due(db: Session, market: Market) -> bool:
    """Pays every current member the allowances due since they were last paid.

    Returns True if anything was paid, so the caller knows to commit.
    """
    allowances = [a for a in market.allowances if a.enabled]
    if not allowances:
        return False
    until = datetime.now(UTC)
    paid = False
    members = db.scalars(
        select(Membership)
        .where(Membership.market_id == market.id, Membership.left_at.is_(None))
        .execution_options(populate_existing=True)
    )
    for membership in members:
        last_paid = membership.allowance_paid_until
        due = sorted(
            (
                (moment, allowance)
                for allowance in allowances
                if allowance.recipients is None or membership.user_id in allowance.recipients
                for moment in payout_times(
                    allowance.schedule,
                    market.time_zone,
                    max(last_paid, allowance.counting_from),
                    until,
                    allowance.periods,
                )
            ),
            key=lambda payout: (payout[0], payout[1].id),
        )
        if not due:
            continue
        # Claim these payouts. If another request claimed them at the same moment, it pays them.
        claimed = db.execute(
            update(Membership)
            .where(Membership.id == membership.id, Membership.allowance_paid_until == last_paid)
            .values(allowance_paid_until=until)
            .execution_options(synchronize_session=False)
        )
        if claimed.rowcount == 0:
            continue
        set_committed_value(membership, "allowance_paid_until", until)
        for moment, allowance in due:
            ledger.record(
                db, membership, allowance.amount, EntryKind.ALLOWANCE, allowance.name, at=moment
            )
        paid = True
    return paid


def restart_all(market: Market) -> None:
    """After the market's time zone changes, every allowance counts from now."""
    now = datetime.now(UTC)
    for allowance in market.allowances:
        allowance.counting_from = now


def replace_allowances(market: Market, wanted: list[AllowanceIn]) -> None:
    """Makes the market's allowances match the list the app sent. The caller commits.

    Allowances with an `id` are updated, ones without are added, and missing ones are removed.
    An allowance whose timing, people or validity ranges changed, or that was switched on, starts
    fresh from now, so nothing from before is paid. Renaming it or changing its amount doesn't.
    """
    now = datetime.now(UTC)
    current = {allowance.id: allowance for allowance in market.allowances}
    # People are chosen among the market's current members.
    ids = {m.user.username: m.user_id for m in market.memberships if m.left_at is None}
    kept: list[Allowance] = []
    for item in wanted:
        schedule = item.schedule.model_dump()
        periods = [p.model_dump() for p in item.periods]
        recipients = None
        if item.recipients is not None:
            unknown = [name for name in item.recipients if name not in ids]
            if unknown:
                raise UnknownAllowance(f"{unknown[0]} isn't in this market.")
            recipients = sorted({ids[name] for name in item.recipients})
        if item.id is None:
            kept.append(
                Allowance(
                    name=item.name,
                    amount=item.amount,
                    enabled=item.enabled,
                    schedule=schedule,
                    recipients=recipients,
                    periods=periods,
                    counting_from=now,
                )
            )
            continue
        allowance = current.pop(item.id, None)
        if allowance is None:
            raise UnknownAllowance("One of these allowances isn't in this market.")
        if (
            allowance.schedule != schedule
            or allowance.recipients != recipients
            or allowance.periods != periods
            or (item.enabled and not allowance.enabled)
        ):
            allowance.counting_from = now
        allowance.name = item.name
        allowance.amount = item.amount
        allowance.enabled = item.enabled
        allowance.schedule = schedule
        allowance.recipients = recipients
        allowance.periods = periods
        kept.append(allowance)
    # Anything not in the list is removed (delete-orphan on Market.allowances).
    market.allowances = kept
