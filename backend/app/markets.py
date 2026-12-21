"""Market endpoints: create a market, see your markets, change settings, see your ledger."""

from datetime import UTC, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import AfterValidator, BaseModel, Field, StringConstraints
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app import allowance, ledger, order_flow, ownership, signals, store
from app.allowance import AllowanceIn, AllowanceView, allowance_view
from app.models import EntryKind, Invite, InviteStatus, LedgerEntry, Market, Membership, User
from app.users import CurrentUser, DbSession

router = APIRouter(prefix="/markets", tags=["markets"])


def known_time_zone(value: str) -> str:
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ValueError("Unknown time zone.") from error
    return value


MarketName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
CurrencyName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]
# Whole coins only. The upper limit keeps totals far from the database's number limits.
Coins = Annotated[int, Field(ge=0, le=1_000_000_000)]
TimeZone = Annotated[str, AfterValidator(known_time_zone)]
# How long a seller has to contest a refund after a missed deadline: 10 seconds to 30 days.
ContestWindow = Annotated[int, Field(ge=10, le=30 * 24 * 3600)]


class MarketCreate(BaseModel):
    name: MarketName
    currency_name: CurrencyName
    starting_amount: Coins
    # The app sends the creator's time zone, like "Asia/Jerusalem".
    time_zone: TimeZone
    transfers_enabled: bool = False
    contest_window_seconds: ContestWindow = 24 * 3600
    limits_edit_price: Coins = 0
    allowances: list[AllowanceIn] = []


class MarketUpdate(BaseModel):
    """Settings to change. Leave out anything that stays the same.

    `allowances` replaces the whole list: keep each existing one's `id`, leave out `id` for new
    ones, and any allowance not in the list is removed.
    """

    name: MarketName | None = None
    currency_name: CurrencyName | None = None
    starting_amount: Coins | None = None
    time_zone: TimeZone | None = None
    transfers_enabled: bool | None = None
    contest_window_seconds: ContestWindow | None = None
    limits_edit_price: Coins | None = None
    allowances: list[AllowanceIn] | None = None


class MarketView(BaseModel):
    id: int
    name: str
    currency_name: str
    starting_amount: int
    time_zone: str
    transfers_enabled: bool
    contest_window_seconds: int
    limits_edit_price: int
    allowances: list[AllowanceView]
    my_balance: int
    # Whether you've set your limits file here yet. New members do it as their first step.
    my_limits_set: bool


class EntryView(BaseModel):
    amount: int
    kind: str
    note: str
    created_at: datetime


class MemberView(BaseModel):
    username: str
    display_name: str
    joined_at: datetime


class LeftMarketView(BaseModel):
    """A market you left recently and can still rejoin yourself."""

    id: int
    name: str
    currency_name: str
    my_balance: int
    left_at: datetime
    rejoin_until: datetime


# How long after leaving you can rejoin by yourself, without a new invite.
REJOIN_WINDOW = timedelta(days=30)


def now() -> datetime:
    return datetime.now(UTC)


def view(membership: Membership) -> MarketView:
    market = membership.market
    return MarketView(
        id=market.id,
        name=market.name,
        currency_name=market.currency_name,
        starting_amount=market.starting_amount,
        time_zone=market.time_zone,
        transfers_enabled=market.transfers_enabled,
        contest_window_seconds=market.contest_window_seconds,
        limits_edit_price=market.limits_edit_price,
        allowances=[allowance_view(a) for a in market.allowances],
        my_balance=membership.balance,
        my_limits_set=membership.limits_set_at is not None,
    )


def set_allowances(market: Market, wanted: list[AllowanceIn]) -> None:
    try:
        allowance.replace_allowances(market, wanted)
    except allowance.UnknownAllowance as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(error)) from error


def catch_up(db: Session, market: Market) -> None:
    """Pays any allowances that came due since the market was last used, and lets the store
    catch up on proposals, offers, and orders whose time is up."""
    from app import codes  # here, because codes uses this module

    paid = allowance.pay_due(db, market)
    paid = codes.expire(db, market.id) or paid
    store_changed, orders = store.catch_up(db, market.id)
    store_changed = ownership.expire(db, market.id) or store_changed
    if paid or store_changed:
        db.commit()
        # Balances or the store changed, so everyone's open screens should show it.
        signals.notify_market(db, market.id)
        # The buyer and seller of each order whose time ran out get a banner about it.
        order_flow.announce(db, orders)


def active_memberships():
    """Memberships of people currently in their market (not left)."""
    return select(Membership).where(Membership.left_at.is_(None))


def get_membership(db: Session, user: User, market_id: int) -> Membership:
    """Your membership in a market. Markets you're not in look the same as ones that don't exist."""
    membership = db.scalar(
        active_memberships().where(Membership.market_id == market_id, Membership.user_id == user.id)
    )
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found.")
    catch_up(db, membership.market)
    return membership


def come_back(membership: Membership, invited_by: User | None) -> None:
    """Makes a former member active again, with their frozen balance. The caller commits.

    Their allowance starts again from now: time away is never paid.
    """
    membership.left_at = None
    membership.joined_at = now()
    membership.allowance_paid_until = now()
    membership.invited_by = invited_by
    membership.market.archived_at = None


def add_member(db: Session, market: Market, user: User, invited_by: User | None) -> Membership:
    """Adds someone to a market. The caller commits.

    Newcomers get the starting amount. Someone coming back gets their frozen balance instead,
    so leaving and rejoining can't be used to collect the starting amount again.
    """
    former = db.scalar(
        select(Membership).where(Membership.market_id == market.id, Membership.user_id == user.id)
    )
    if former is not None:
        come_back(former, invited_by)
        return former

    membership = Membership(market=market, user=user, invited_by=invited_by)
    db.add(membership)
    db.flush()
    if market.starting_amount > 0:
        ledger.record(
            db, membership, market.starting_amount, EntryKind.STARTING_AMOUNT, "Starting amount"
        )
    return membership


@router.post("", status_code=status.HTTP_201_CREATED)
def create_market(new: MarketCreate, user: CurrentUser, db: DbSession) -> MarketView:
    """Creates a market. You become its first member and get its starting amount."""
    market = Market(**new.model_dump(exclude={"allowances"}))
    # A new market has no allowances yet, so any ids sent are ignored.
    set_allowances(market, [a.model_copy(update={"id": None}) for a in new.allowances])
    db.add(market)
    membership = add_member(db, market, user, invited_by=None)
    db.commit()
    return view(membership)


@router.get("")
def list_my_markets(user: CurrentUser, db: DbSession) -> list[MarketView]:
    """Your markets, in the order you set (new ones after the others, in the order you joined)."""
    memberships = db.scalars(
        active_memberships()
        .where(Membership.user_id == user.id)
        .order_by(Membership.position.asc().nulls_last(), Membership.joined_at)
    ).all()
    for membership in memberships:
        catch_up(db, membership.market)
    return [view(membership) for membership in memberships]


class MarketOrder(BaseModel):
    """Your markets' IDs, in the order you want them."""

    market_ids: list[int]


@router.put("/order", status_code=status.HTTP_204_NO_CONTENT)
def reorder_markets(order: MarketOrder, user: CurrentUser, db: DbSession) -> None:
    """Sets the order of your markets, for the home screen and the menu."""
    memberships = {
        m.market_id: m
        for m in db.scalars(active_memberships().where(Membership.user_id == user.id))
    }
    if set(order.market_ids) != set(memberships) or len(order.market_ids) != len(memberships):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "Send each of your markets exactly once."
        )
    for position, market_id in enumerate(order.market_ids):
        memberships[market_id].position = position
    db.commit()
    # Your other screens (like the menu) show the new order at once.
    signals.notify(db, [user.firebase_uid], "markets")


@router.get("/left")
def list_left_markets(user: CurrentUser, db: DbSession) -> list[LeftMarketView]:
    """Markets you left in the last 30 days. You can rejoin these yourself."""
    memberships = db.scalars(
        select(Membership)
        .where(Membership.user_id == user.id, Membership.left_at > now() - REJOIN_WINDOW)
        .order_by(Membership.left_at.desc())
    )
    return [
        LeftMarketView(
            id=m.market.id,
            name=m.market.name,
            currency_name=m.market.currency_name,
            my_balance=m.balance,
            left_at=m.left_at,
            rejoin_until=m.left_at + REJOIN_WINDOW,
        )
        for m in memberships
    ]


@router.get("/{market_id}")
def get_market(market_id: int, user: CurrentUser, db: DbSession) -> MarketView:
    return view(get_membership(db, user, market_id))


@router.patch("/{market_id}")
def change_settings(
    market_id: int, changes: MarketUpdate, user: CurrentUser, db: DbSession
) -> MarketView:
    """Any member can change the settings (all members are equal).

    Allowances already due are paid first (under the old settings). An allowance whose timing
    changes, or that's switched on, starts fresh from now. So does every allowance when the
    market's time zone changes.
    """
    membership = get_membership(db, user, market_id)
    market = membership.market
    changed = changes.model_dump(exclude_unset=True, exclude_none=True, exclude={"allowances"})
    for setting, value in changed.items():
        setattr(market, setting, value)
    if "time_zone" in changed:
        allowance.restart_all(market)
    if changes.allowances is not None:
        set_allowances(market, changes.allowances)
    db.commit()
    signals.notify_market(db, market_id)
    return view(membership)


@router.get("/{market_id}/members")
def list_members(market_id: int, user: CurrentUser, db: DbSession) -> list[MemberView]:
    """Everyone in the market. Other people's balances stay private."""
    membership = get_membership(db, user, market_id)
    members = db.scalars(
        active_memberships()
        .where(Membership.market_id == membership.market_id)
        .order_by(Membership.joined_at, Membership.id)
    )
    return [
        MemberView(
            username=m.user.username, display_name=m.user.display_name, joined_at=m.joined_at
        )
        for m in members
    ]


@router.post("/{market_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave_market(market_id: int, user: CurrentUser, db: DbSession) -> None:
    """Leaves the market. Your coins are frozen, and invites you sent are cancelled.

    Not possible while you have committed offers or orders to deliver. Your other offers are
    removed, proposals waiting for you are declined, you stop owning products, and you get up
    from every game table with your stack. You can
    rejoin yourself within 30 days. If you were the last member, the market is archived.
    """
    membership = get_membership(db, user, market_id)
    store.leave_store(db, market_id, user.id)
    ownership.leave(db, market_id, user.id)
    from app import tables  # here, because tables uses this module

    tables.leave_all(db, market_id, user.id)
    # Lock the market so two last members leaving at once can't both miss archiving it.
    market = db.get(Market, market_id, with_for_update=True, populate_existing=True)
    membership.left_at = now()

    # Otherwise a friend could join with your invite long after you left.
    cancelled_for = db.scalars(
        update(Invite)
        .where(
            Invite.market_id == market_id,
            Invite.invited_by_id == user.id,
            Invite.status == InviteStatus.PENDING,
        )
        .values(status=InviteStatus.CANCELLED)
        .returning(Invite.invited_user_id)
    ).all()

    db.flush()
    still_in = db.scalar(
        select(func.count()).select_from(
            active_memberships().where(Membership.market_id == market_id).subquery()
        )
    )
    if still_in == 0:
        market.archived_at = now()
    db.commit()

    uninvited = db.scalars(select(User.firebase_uid).where(User.id.in_(cancelled_for))).all()
    signals.notify(db, uninvited, "invite")
    signals.notify_market(db, market_id, f"{user.display_name} left {market.name}", topic="members")


@router.post("/{market_id}/rejoin")
def rejoin_market(market_id: int, user: CurrentUser, db: DbSession) -> MarketView:
    """Rejoins a market you left within the last 30 days, with your frozen coins."""
    membership = db.scalar(
        select(Membership).where(
            Membership.market_id == market_id,
            Membership.user_id == user.id,
            Membership.left_at.is_not(None),
        )
    )
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Market not found.")
    if membership.left_at <= now() - REJOIN_WINDOW:
        raise HTTPException(
            status.HTTP_410_GONE, "It's been more than 30 days. You need a new invite."
        )
    come_back(membership, invited_by=membership.invited_by)
    db.commit()
    signals.notify_market(
        db,
        market_id,
        f"{user.display_name} is back in {membership.market.name}",
        but=user,
        topic="members",
    )
    return view(membership)


@router.get("/{market_id}/ledger")
def my_ledger(
    market_id: int,
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[EntryView]:
    """Your recent coin movements in this market, newest first."""
    membership = get_membership(db, user, market_id)
    entries = db.scalars(
        select(LedgerEntry)
        .where(LedgerEntry.membership_id == membership.id)
        .order_by(LedgerEntry.created_at.desc(), LedgerEntry.id.desc())
        .limit(limit)
    )
    return [
        EntryView(amount=e.amount, kind=e.kind, note=e.note, created_at=e.created_at)
        for e in entries
    ]
