"""Invite codes: anyone with a code joins the market and gets a gift (decision 0032).

Any member can create a code, with a welcome message, a gift for each person who uses it, a
number of uses, and an expiry. The gifts come from the creator's balance: all of them are held
when the code is created, so using it can't fail. Whatever isn't used comes back when the code is
cancelled or expires. Someone already in the market just gets the gift and the message.
"""

import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import ledger, signals
from app.markets import add_member, get_membership
from app.models import (
    CodeStatus,
    EntryKind,
    InviteCode,
    InviteCodeUse,
    Market,
    Membership,
)
from app.push_details import coins
from app.users import CurrentUser, DbSession

router = APIRouter(tags=["codes"])

# No look-alikes: no I, O, 0 or 1.
# How the welcome moment looks to whoever uses the code.
Style = Literal["classic", "celebration", "hearts", "fireworks", "stars", "snow"]

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
LENGTH = 8


class CodeCreate(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
    # Coins for each person who uses it. 0 means no gift, just the message.
    gift: Annotated[int, Field(ge=0, le=1_000_000_000)] = 0
    uses: Annotated[int, Field(ge=1, le=100)] = 1
    # From a minute to a year. 30 days if not given.
    expires_in_seconds: Annotated[int, Field(ge=60, le=365 * 86400)] = 30 * 86400
    # Whether the gift's amount shows before it's opened.
    show_gift: bool = True
    style: Style = "classic"


class CodeChange(BaseModel):
    show_gift: bool


class CodeView(BaseModel):
    """A code as its creator sees it."""

    id: int
    code: str  # with a dash, like "K7Q4-M2XP"
    message: str
    gift: int
    uses: int
    uses_left: int
    status: str
    show_gift: bool
    style: str
    created_at: datetime
    expires_at: datetime


class CodePreview(BaseModel):
    """What someone about to use a code sees."""

    code: str
    market_name: str
    currency_name: str
    from_name: str
    # The gift for each person. None when its creator hides it until it's opened.
    gift: int | None
    has_gift: bool
    already_member: bool


class CodeUsed(BaseModel):
    market_id: int
    market_name: str
    currency_name: str
    from_name: str
    message: str
    gift: int
    # True if they joined the market with it, False if they were already in it.
    joined: bool
    style: str


def now() -> datetime:
    return datetime.now(UTC)


def show(code: str) -> str:
    return f"{code[:4]}-{code[4:]}"


def clean(typed: str) -> str:
    """A code as typed, with dashes, spaces and lowercase allowed."""
    return "".join(c for c in typed.upper() if c.isalnum())


def code_view(code: InviteCode) -> CodeView:
    return CodeView(
        id=code.id,
        code=show(code.code),
        message=code.message,
        gift=code.gift,
        uses=code.uses,
        uses_left=code.uses_left,
        status=code.status,
        show_gift=code.show_gift,
        style=code.style,
        created_at=code.created_at,
        expires_at=code.expires_at,
    )


def end(db: Session, code: InviteCode, new_status: CodeStatus) -> None:
    """Ends a code and returns its unused gifts to its creator. The caller commits."""
    unused = code.gift * code.uses_left
    code.status = new_status
    code.uses_left = 0
    code.dismissed = new_status == CodeStatus.CANCELLED
    if unused > 0:
        note = f"Back from code {show(code.code)}"
        ledger.record(db, code.creator, unused, EntryKind.CODE_RETURNED, note)


def expire(db: Session, market_id: int) -> bool:
    """Ends this market's codes whose time is up. Returns True if any did, so the caller commits."""
    due = db.scalars(
        select(InviteCode)
        .where(
            InviteCode.market_id == market_id,
            InviteCode.status == CodeStatus.ACTIVE,
            InviteCode.expires_at <= now(),
        )
        .with_for_update(skip_locked=True)
    ).all()
    for code in due:
        end(db, code, CodeStatus.EXPIRED)
    return bool(due)


@router.post("/markets/{market_id}/codes", status_code=status.HTTP_201_CREATED)
def create_code(market_id: int, new: CodeCreate, user: CurrentUser, db: DbSession) -> CodeView:
    """Creates a code. All its gifts are held from your balance now."""
    membership = get_membership(db, user, market_id)
    code = InviteCode(
        market_id=market_id,
        creator=membership,
        code="".join(secrets.choice(ALPHABET) for _ in range(LENGTH)),
        message=new.message,
        gift=new.gift,
        uses=new.uses,
        uses_left=new.uses,
        show_gift=new.show_gift,
        style=new.style,
        expires_at=now() + timedelta(seconds=new.expires_in_seconds),
    )
    db.add(code)
    db.flush()
    total = new.gift * new.uses
    if total > 0:
        try:
            note = f"Held for code {show(code.code)}"
            ledger.record(db, membership, -total, EntryKind.CODE_HELD, note)
        except ledger.NotEnoughCoins:
            db.rollback()
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"The gifts add up to {total:,}, and you don't have that many.",
            ) from None
    db.commit()
    signals.notify(db, [user.firebase_uid], f"market:{market_id}")
    return code_view(code)


@router.get("/markets/{market_id}/codes")
def my_codes(market_id: int, user: CurrentUser, db: DbSession) -> list[CodeView]:
    """The codes you created in this market, newest first. Cancelled and dismissed ones are left
    out: the coins that came back are in your history."""
    membership = get_membership(db, user, market_id)
    codes = db.scalars(
        select(InviteCode)
        .where(
            InviteCode.creator_membership_id == membership.id,
            InviteCode.dismissed.is_(False),
        )
        .order_by(InviteCode.created_at.desc(), InviteCode.id.desc())
        .limit(50)
    )
    return [code_view(code) for code in codes]


@router.post("/markets/{market_id}/codes/{code_id}/cancel")
def cancel_code(market_id: int, code_id: int, user: CurrentUser, db: DbSession) -> CodeView:
    """Ends one of your codes. Its unused gifts come back to you."""
    code = my_code(db, get_membership(db, user, market_id), code_id)
    if code.status == CodeStatus.ACTIVE:
        end(db, code, CodeStatus.CANCELLED)
        db.commit()
        signals.notify(db, [user.firebase_uid], f"market:{market_id}")
    return code_view(code)


def my_code(db: Session, membership: Membership, code_id: int) -> InviteCode:
    code = db.scalar(
        select(InviteCode)
        .where(InviteCode.id == code_id, InviteCode.creator_membership_id == membership.id)
        .with_for_update()
    )
    if code is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Code not found.")
    return code


@router.patch("/markets/{market_id}/codes/{code_id}")
def change_code(
    market_id: int, code_id: int, change: CodeChange, user: CurrentUser, db: DbSession
) -> CodeView:
    """Changes whether one of your codes shows its gift's amount before it's opened."""
    code = my_code(db, get_membership(db, user, market_id), code_id)
    code.show_gift = change.show_gift
    db.commit()
    return code_view(code)


@router.post("/markets/{market_id}/codes/{code_id}/dismiss")
def dismiss_code(market_id: int, code_id: int, user: CurrentUser, db: DbSession) -> CodeView:
    """Removes one of your codes that ended (used up or expired) from your list."""
    code = my_code(db, get_membership(db, user, market_id), code_id)
    if code.status == CodeStatus.ACTIVE:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This code still works. Cancel it to remove it."
        )
    code.dismissed = True
    db.commit()
    return code_view(code)


def find(db: Session, typed: str) -> InviteCode:
    """A code that can still be used, or a clear error."""
    code = db.scalar(select(InviteCode).where(InviteCode.code == clean(typed)))
    if code is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no such code. Check the letters.")
    if code.status == CodeStatus.ACTIVE and code.expires_at <= now():
        expire(db, code.market_id)
        db.commit()
    if code.status != CodeStatus.ACTIVE:
        reasons = {
            CodeStatus.USED_UP: "This code has been used up.",
            CodeStatus.CANCELLED: "This code was cancelled.",
            CodeStatus.EXPIRED: "This code has expired.",
        }
        raise HTTPException(status.HTTP_410_GONE, reasons.get(code.status, "Code not found."))
    return code


def active_member(db: Session, market: Market, user_id: int) -> Membership | None:
    return db.scalar(
        select(Membership).where(
            Membership.market_id == market.id,
            Membership.user_id == user_id,
            Membership.left_at.is_(None),
        )
    )


def check_can_use(db: Session, code: InviteCode, user_id: int) -> None:
    if code.creator.user_id == user_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That's your own code.")
    used = db.scalar(
        select(InviteCodeUse).where(
            InviteCodeUse.code_id == code.id, InviteCodeUse.user_id == user_id
        )
    )
    if used is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already used this code.")


@router.get("/codes/{typed}")
def preview_code(typed: str, user: CurrentUser, db: DbSession) -> CodePreview:
    """What a code gives, before using it."""
    code = find(db, typed)
    check_can_use(db, code, user.id)
    return CodePreview(
        code=show(code.code),
        market_name=code.market.name,
        currency_name=code.market.currency_name,
        from_name=code.creator.user.display_name,
        gift=code.gift if code.show_gift else None,
        has_gift=code.gift > 0,
        already_member=active_member(db, code.market, user.id) is not None,
    )


@router.post("/codes/{typed}/use")
def use_code(typed: str, user: CurrentUser, db: DbSession) -> CodeUsed:
    """Uses a code: joins its market if you're not in it, and gets its gift."""
    code = find(db, typed)
    check_can_use(db, code, user.id)
    # Take one use. If the last one was just taken by someone else, nothing happens here.
    taken = db.execute(
        update(InviteCode)
        .where(
            InviteCode.id == code.id,
            InviteCode.status == CodeStatus.ACTIVE,
            InviteCode.uses_left > 0,
        )
        .values(
            uses_left=InviteCode.uses_left - 1,
        )
        .execution_options(synchronize_session=False)
    )
    if taken.rowcount == 0:
        db.rollback()
        raise HTTPException(status.HTTP_410_GONE, "This code has been used up.")
    db.refresh(code)
    if code.uses_left == 0:
        code.status = CodeStatus.USED_UP

    market = code.market
    creator = code.creator
    membership = active_member(db, market, user.id)
    joined = membership is None
    try:
        if joined:
            membership = add_member(db, market, user, invited_by=creator.user)
        db.add(InviteCodeUse(code_id=code.id, user_id=user.id))
        db.flush()
        if code.gift > 0:
            note = f"Gift from {creator.user.display_name}"
            ledger.record(db, membership, code.gift, EntryKind.CODE_GIFT, note, other=creator)
        db.commit()
    except IntegrityError as error:
        # The same code used twice at the same moment (a double tap).
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already used this code.") from error

    if joined:
        signals.notify_market(
            db, market.id, f"{user.display_name} joined {market.name}", but=user, topic="members"
        )
    signals.notify(
        db,
        [creator.user.firebase_uid],
        f"market:{market.id}",
        f"{user.display_name} used your code {show(code.code)}",
        f"/markets/{market.id}/codes",
        "good",
        topic="coins",
        details=f"{user.display_name} got {coins(market, code.gift)} from it." if code.gift else "",
    )
    return CodeUsed(
        market_id=market.id,
        market_name=market.name,
        currency_name=market.currency_name,
        from_name=creator.user.display_name,
        message=code.message,
        gift=code.gift,
        joined=joined,
        style=code.style,
    )
