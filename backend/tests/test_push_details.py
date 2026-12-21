from datetime import UTC, datetime

from app.models import Market
from app.push_details import coins, span, when

JERUSALEM = Market(currency_name="stars", time_zone="Asia/Jerusalem")
# Monday 2026-12-21, 10:00 in Jerusalem.
NOW = datetime(2026, 12, 21, 8, 0, tzinfo=UTC)


def at(day: int, hour: int, minute: int = 0) -> datetime:
    """A moment in December 2026, in UTC (Jerusalem is 2 hours ahead in winter)."""
    return datetime(2026, 12, day, hour - 2, minute, tzinfo=UTC)


def test_coins_are_in_the_markets_currency():
    assert coins(JERUSALEM, 1500) == "1,500 stars"


def test_times_are_said_like_people_say_them_in_the_markets_time_zone():
    assert when(JERUSALEM, at(21, 18), NOW) == "today at 18:00"
    assert when(JERUSALEM, at(22, 9, 30), NOW) == "tomorrow at 9:30"
    assert when(JERUSALEM, at(25, 18), NOW) == "Friday at 18:00"
    assert when(JERUSALEM, at(30, 18), NOW) == "30 Dec at 18:00"
    assert when(JERUSALEM, at(20, 18), NOW) == "20 Dec at 18:00"  # already past


def test_lengths_of_time():
    assert span(2 * 86400 + 3600) == "2 days"
    assert span(3600) == "1 hour"
    assert span(30 * 60) == "30 minutes"
    assert span(10) == "less than a minute"
