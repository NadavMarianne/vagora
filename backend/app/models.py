"""Database tables."""

from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class User(Base):
    """A person's vagora profile. Firebase knows how they log in; this knows who they are here."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    firebase_uid: Mapped[str] = mapped_column(String(128), unique=True)
    # Stored in lowercase, so "Nadav" and "nadav" are the same username.
    username: Mapped[str] = mapped_column(String(20), unique=True)
    display_name: Mapped[str] = mapped_column(String(30))
    # The app's look this person picked (see frontend/src/lib/themes.ts).
    theme: Mapped[str] = mapped_column(String(20), server_default="night")
    # How much each topic pushes to their phone, like {"orders": "important"} (see app/push.py).
    # A topic that isn't here pushes everything.
    push_levels: Mapped[dict[str, str]] = mapped_column(JSONB, server_default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PushToken(Base):
    """One phone that gets this person's push notifications: its Firebase Cloud Messaging address.

    A phone has one address at a time. If someone else logs in on it, the address moves to them.
    """

    __tablename__ = "push_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    token: Mapped[str] = mapped_column(String(500), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Market(Base):
    """A market and its settings. Its rules are data, not code."""

    __tablename__ = "markets"
    __table_args__ = (CheckConstraint("starting_amount >= 0", name="starting_amount_not_negative"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50))
    currency_name: Mapped[str] = mapped_column(String(20))
    starting_amount: Mapped[int] = mapped_column(BigInteger)
    transfers_enabled: Mapped[bool] = mapped_column(server_default="false")
    # After a buyer cancels a missed order, how long the seller has to contest the refund.
    contest_window_seconds: Mapped[int] = mapped_column(server_default="86400")
    # What an edit of your limits file costs (decision 0022). The coins vanish.
    limits_edit_price: Mapped[int] = mapped_column(BigInteger, server_default="0")
    # A time zone name like "Asia/Jerusalem". Schedules use it.
    time_zone: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set when the last member leaves. Deleted for good 30 days later unless someone rejoins.
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    memberships: Mapped[list["Membership"]] = relationship(back_populates="market")
    allowances: Mapped[list["Allowance"]] = relationship(
        back_populates="market", cascade="all, delete-orphan", order_by="Allowance.id"
    )


class Allowance(Base):
    """Coins members get on a schedule. A market can have any number of them."""

    __tablename__ = "allowances"
    __table_args__ = (CheckConstraint("amount > 0", name="allowance_amount_positive"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    market_id: Mapped[int] = mapped_column(ForeignKey("markets.id"), index=True)
    # Shown on each payout, like "Pocket money". Doesn't have to be unique.
    name: Mapped[str] = mapped_column(String(50))
    amount: Mapped[int] = mapped_column(BigInteger)
    enabled: Mapped[bool] = mapped_column(server_default="true")
    # When it's paid, as described by AllowanceSchedule in app/allowance.py. Stored as JSON.
    schedule: Mapped[dict] = mapped_column(JSONB)
    # Payouts count from this moment. Reset when the allowance is created, switched on, or its
    # timing changes, so nothing from before then is paid.
    counting_from: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # Who gets it: user IDs, or None for everyone (including people who join later).
    recipients: Mapped[list[int] | None] = mapped_column(JSONB)
    # When it's valid: a list of ranges like {"start": "2026-12-11T09:00", "end": null}, in the
    # market's time zone. Empty means always. See ValidityRange in app/allowance.py.
    periods: Mapped[list[dict]] = mapped_column(JSONB, server_default="[]")

    market: Mapped[Market] = relationship(back_populates="allowances")


class Membership(Base):
    """A person in a market, with their balance there."""

    __tablename__ = "memberships"
    __table_args__ = (
        UniqueConstraint("market_id", "user_id", name="one_membership_per_market"),
        # No debt: the database itself refuses a negative balance.
        CheckConstraint("balance >= 0", name="balance_not_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    market_id: Mapped[int] = mapped_column(ForeignKey("markets.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # Always equal to the sum of this membership's ledger entries (see app/ledger.py).
    balance: Mapped[int] = mapped_column(BigInteger, server_default="0")
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Who invited this person. Empty for the person who created the market.
    invited_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # Set when they leave. Their balance stays frozen here until they come back.
    left_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Allowances are paid up to this moment. Time away from the market is never paid.
    allowance_paid_until: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # When they first set their limits file. Empty until then (a new member's first step).
    limits_set_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # How many edits of the limits file they made after setting it. The first one is free.
    limits_edits: Mapped[int] = mapped_column(server_default="0")
    # Where this market shows in this person's list (their own order). Empty: after the others,
    # in the order they joined.
    position: Mapped[int | None] = mapped_column()

    market: Mapped[Market] = relationship(back_populates="memberships")
    user: Mapped[User] = relationship(foreign_keys=[user_id])
    invited_by: Mapped[User | None] = relationship(foreign_keys=[invited_by_id])


class InviteStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class Invite(Base):
    """An invitation for someone to join a market. They accept or decline it."""

    __tablename__ = "invites"
    __table_args__ = (
        # At most one pending invite per person per market.
        Index(
            "one_pending_invite_per_person",
            "market_id",
            "invited_user_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    market_id: Mapped[int] = mapped_column(ForeignKey("markets.id"))
    invited_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    invited_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(20), server_default=InviteStatus.PENDING)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    market: Mapped[Market] = relationship()
    invited_user: Mapped[User] = relationship(foreign_keys=[invited_user_id])
    invited_by: Mapped[User] = relationship(foreign_keys=[invited_by_id])


class CodeStatus(StrEnum):
    ACTIVE = "active"
    USED_UP = "used_up"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class InviteCode(Base):
    """A code anyone can use to join a market and get a gift (decision 0032)."""

    __tablename__ = "invite_codes"
    __table_args__ = (
        CheckConstraint("gift >= 0", name="code_gift_not_negative"),
        CheckConstraint("uses_left >= 0 AND uses_left <= uses", name="code_uses_left_in_range"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    market_id: Mapped[int] = mapped_column(ForeignKey("markets.id"), index=True)
    # The creator's membership: the gifts are held from it, and come back to it.
    creator_membership_id: Mapped[int] = mapped_column(ForeignKey("memberships.id"), index=True)
    # 8 characters without look-alikes, stored without the dash, like "K7Q4M2XP".
    code: Mapped[str] = mapped_column(String(8), unique=True)
    message: Mapped[str] = mapped_column(String(500), server_default="")
    # Coins for each person who uses it.
    gift: Mapped[int] = mapped_column(BigInteger)
    uses: Mapped[int] = mapped_column()
    uses_left: Mapped[int] = mapped_column()
    status: Mapped[str] = mapped_column(String(20), server_default=CodeStatus.ACTIVE)
    # Whether the gift's amount shows before it's opened. Hidden, it's a surprise ("+???").
    show_gift: Mapped[bool] = mapped_column(server_default="true")
    # How the welcome moment looks, like "classic" (coins) or "celebration" (confetti, balloons).
    style: Mapped[str] = mapped_column(String(20), server_default="classic")
    # Removed from its creator's list: cancelled, or dismissed after it ended.
    dismissed: Mapped[bool] = mapped_column(server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    market: Mapped[Market] = relationship()
    creator: Mapped[Membership] = relationship()


class InviteCodeUse(Base):
    """Someone using an invite code. Each person can use a code once."""

    __tablename__ = "invite_code_uses"
    __table_args__ = (UniqueConstraint("code_id", "user_id", name="one_use_per_person"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    code_id: Mapped[int] = mapped_column(ForeignKey("invite_codes.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship()


class EntryKind(StrEnum):
    """Why coins moved."""

    STARTING_AMOUNT = "starting_amount"
    ALLOWANCE = "allowance"
    PURCHASE = "purchase"  # the price leaves the buyer and is held
    SALE = "sale"  # held coins reach the seller
    REFUND = "refund"  # held coins return to the buyer
    LIMITS_EDIT = "limits_edit"  # paid to edit the limits file; the coins vanish
    TABLE_BUY_IN = "table_buy_in"  # coins taken to a game table (sitting down or topping up)
    TABLE_CASH_OUT = "table_cash_out"  # a stack brought back from a game table
    SENT = "sent"  # sent to another member (issue #46)
    RECEIVED = "received"  # sent by another member
    CODE_HELD = "code_held"  # an invite code's gifts, held from its creator (decision 0032)
    CODE_GIFT = "code_gift"  # a gift received by using an invite code
    CODE_RETURNED = "code_returned"  # unused gifts back to the creator of an ended code
    REMOVED = "removed"  # taken out of your own balance, like a mistake fixed; they vanish


class LedgerEntry(Base):
    """One movement of coins. Entries are only ever added, never changed."""

    __tablename__ = "ledger_entries"
    __table_args__ = (CheckConstraint("amount <> 0", name="amount_not_zero"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    membership_id: Mapped[int] = mapped_column(ForeignKey("memberships.id"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(String(30))
    note: Mapped[str] = mapped_column(String(100))
    # For coins sent between members: the other side's membership (who they went to, or came
    # from). Empty for everything else.
    other_membership_id: Mapped[int | None] = mapped_column(ForeignKey("memberships.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CoinMode(StrEnum):
    """Where the coins of a completed order go. Each product's creator picks one."""

    TO_SELLER = "to_seller"
    VANISH = "vanish"


class Product(Base):
    """Something that can be bought in a market's store. Members sell it through offers."""

    __tablename__ = "products"

    id: Mapped[int] = mapped_column(primary_key=True)
    market_id: Mapped[int] = mapped_column(ForeignKey("markets.id"), index=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(50))
    description: Mapped[str] = mapped_column(String(500), server_default="")
    coin_mode: Mapped[str] = mapped_column(String(20))
    # How long a seller has to answer a proposal for this product.
    proposal_expiry_seconds: Mapped[int] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set when the creator closes it: no new proposals, and offers without a commitment end.
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    creator: Mapped[User] = relationship()
    owners: Mapped[list["ProductOwner"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductOwner.added_at"
    )
    requests: Mapped[list["ProductRequest"]] = relationship(
        back_populates="product", order_by="ProductRequest.id"
    )
    proposals: Mapped[list["Proposal"]] = relationship(
        back_populates="product", order_by="Proposal.id"
    )
    offers: Mapped[list["Offer"]] = relationship(back_populates="product", order_by="Offer.id")


class ProductOwner(Base):
    """Someone who owns a product. With several owners, changes need all of them to approve."""

    __tablename__ = "product_owners"
    __table_args__ = (UniqueConstraint("product_id", "user_id", name="one_ownership_per_person"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    product: Mapped["Product"] = relationship(back_populates="owners")
    user: Mapped[User] = relationship()


class RequestKind(StrEnum):
    EDIT = "edit"  # change the name or description
    CLOSE = "close"
    ADD_OWNER = "add_owner"
    REMOVE_OWNER = "remove_owner"


class RequestStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"  # everyone approved, and the change was made
    DECLINED = "declined"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class ProductRequest(Base):
    """A change to a product that every owner must approve (see app/ownership.py)."""

    __tablename__ = "product_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    requested_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    # The person to add or remove as an owner.
    member_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # For an edit: the new values. Empty means unchanged.
    new_name: Mapped[str | None] = mapped_column(String(50))
    new_description: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(20), server_default=RequestStatus.PENDING)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    product: Mapped["Product"] = relationship(back_populates="requests")
    requested_by: Mapped[User] = relationship(foreign_keys=[requested_by_id])
    member: Mapped[User | None] = relationship(foreign_keys=[member_id])
    approvals: Mapped[list["RequestApproval"]] = relationship(cascade="all, delete-orphan")


class RequestApproval(Base):
    """One person's yes to a product request."""

    __tablename__ = "request_approvals"
    __table_args__ = (UniqueConstraint("request_id", "user_id", name="one_approval_per_person"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("product_requests.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship()


class ProposalStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class Proposal(Base):
    """An invitation to sell a product at a price. The seller accepts or declines."""

    __tablename__ = "proposals"
    __table_args__ = (
        CheckConstraint("price > 0", name="proposal_price_positive"),
        # At most one pending proposal per seller per product.
        Index(
            "one_pending_proposal_per_seller",
            "product_id",
            "seller_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    seller_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    price: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(20), server_default=ProposalStatus.PENDING)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    product: Mapped[Product] = relationship(back_populates="proposals")
    seller: Mapped[User] = relationship()


class Offer(Base):
    """One seller's offer of a product: the price and the seller's terms."""

    __tablename__ = "offers"
    __table_args__ = (
        CheckConstraint("price > 0", name="offer_price_positive"),
        CheckConstraint("stock IS NULL OR stock >= 0", name="offer_stock_not_negative"),
        # At most one offer per seller per product that hasn't been removed.
        Index(
            "one_offer_per_seller",
            "product_id",
            "seller_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    seller_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    price: Mapped[int] = mapped_column(BigInteger)
    # "deadline": done within `duration_seconds` of buying. "on_request": the buyer asks for it
    # in person, any time within `duration_seconds` of buying.
    delivery: Mapped[str] = mapped_column(String(20))
    duration_seconds: Mapped[int] = mapped_column(BigInteger)
    refundable: Mapped[bool] = mapped_column()
    # How much of the price a refund gives back, 1 to 100.
    refund_percent: Mapped[int] = mapped_column(server_default="100")
    # How many more times it can be bought. Empty means no limit.
    stock: Mapped[int | None] = mapped_column()
    # The commitment, if any (see app/offers.py): the price can't go above `committed_price`
    # until it's released, by time (`committed_until`), by purchases (`committed_stock` left),
    # or both, released when the first runs out ("first") or when both do ("all").
    committed_price: Mapped[int | None] = mapped_column(BigInteger)
    committed_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    committed_stock: Mapped[int | None] = mapped_column()
    commitment_release: Mapped[str | None] = mapped_column(String(10))
    # Removed on its own from this moment, once any commitment is released.
    remove_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    product: Mapped[Product] = relationship(back_populates="offers")
    seller: Mapped[User] = relationship()


class OrderStatus(StrEnum):
    OPEN = "open"  # bought, waiting for the seller
    DONE_CLAIMED = "done_claimed"  # the seller said "I did it"; the buyer confirms or disputes
    DISPUTED = "disputed"  # the two sides disagree; coins held until it's settled
    # A missed deadline: the time ran out, or the buyer said the seller refused. The buyer
    # chooses what happens next, with no time limit. Doing nothing is waiting for it late.
    MISSED = "missed"
    NEW_DEADLINE_ASKED = "new_deadline_asked"  # the buyer proposed a new deadline
    # The buyer cancelled after a missed deadline. The seller can contest it for a while.
    CANCEL_PENDING = "cancel_pending"
    COMPLETED = "completed"
    CANCELLED = "cancelled"  # the buyer cancelled in time, or a refund was given
    DISCARDED = "discarded"  # the buyer gave it up without a refund
    EXPIRED = "expired"  # an "on request" order that was never asked for
    NOT_DELIVERED = "not_delivered"  # cancelled after a missed deadline, fully refunded
    SELLER_ENDED = "seller_ended"  # the seller ended it after a missed deadline (counts as refused)


class Order(Base):
    """One purchase. It keeps the price and terms it was bought with, whatever the offer does."""

    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint("price > 0", name="order_price_positive"),
        Index("orders_by_market_and_status", "market_id", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    market_id: Mapped[int] = mapped_column(ForeignKey("markets.id"))
    offer_id: Mapped[int] = mapped_column(ForeignKey("offers.id"), index=True)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    seller_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # Copied from the product and offer at the time of buying.
    product_name: Mapped[str] = mapped_column(String(50))
    coin_mode: Mapped[str] = mapped_column(String(20))
    price: Mapped[int] = mapped_column(BigInteger)
    delivery: Mapped[str] = mapped_column(String(20))
    refundable: Mapped[bool] = mapped_column()
    refund_percent: Mapped[int] = mapped_column()
    status: Mapped[str] = mapped_column(String(20), server_default=OrderStatus.OPEN)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # The deadline ("deadline") or the end of the validity ("on_request").
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # When the seller said "I did it". It completes on its own a while later unless disputed.
    done_claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # A non-refundable order whose buyer asked the seller for a refund.
    refund_requested: Mapped[bool] = mapped_column(server_default="false")
    # When the last deadline was missed, and how many times one was.
    missed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    missed_count: Mapped[int] = mapped_column(server_default="0")
    # A new deadline the buyer proposed: how long, counted from when the seller agrees, and
    # when it was asked and until when the seller can answer.
    new_deadline_seconds: Mapped[int | None] = mapped_column(BigInteger)
    new_deadline_asked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    new_deadline_answer_by: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # While cancelling after a missed deadline: when the buyer cancelled, and when the refund
    # goes through unless the seller contests it first.
    contest_from: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    contest_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    offer: Mapped[Offer] = relationship()
    buyer: Mapped[User] = relationship(foreign_keys=[buyer_id])
    seller: Mapped[User] = relationship(foreign_keys=[seller_id])


class Notification(Base):
    """A message for one person, kept so they can see it later in their list."""

    __tablename__ = "notifications"
    __table_args__ = (Index("notifications_by_user", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    message: Mapped[str] = mapped_column(String(200))
    # The app page it opens, like "/markets/12/orders/3".
    path: Mapped[str] = mapped_column(String(200), server_default="")
    # How important it is, which sets its color (see app/signals.py).
    level: Mapped[str] = mapped_column(String(10), server_default="info")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LimitItem(Base):
    """One line of a member's limits file: something never allowed for them (decision 0022).

    Lines are never changed or deleted. A removed line keeps its removal time, so the file can be
    seen as it was at any moment.
    """

    __tablename__ = "limit_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    membership_id: Mapped[int] = mapped_column(ForeignKey("memberships.id"), index=True)
    text: Mapped[str] = mapped_column(String(100))
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PokerTable(Base):
    """A poker table in a market's Games section (decision 0030).

    The cards are real; the table holds the chips. Its settings are fixed while a hand is played.
    """

    __tablename__ = "poker_tables"
    __table_args__ = (
        CheckConstraint("max_players BETWEEN 2 AND 9", name="table_players_2_to_9"),
        CheckConstraint("small_blind > 0", name="table_small_blind_positive"),
        CheckConstraint(
            "min_buy_in >= 2 * small_blind AND max_buy_in >= min_buy_in",
            name="table_buy_ins_in_order",
        ),
        CheckConstraint("turn_seconds IS NULL OR turn_seconds > 0", name="table_turn_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    market_id: Mapped[int] = mapped_column(ForeignKey("markets.id"), index=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(40))
    max_players: Mapped[int] = mapped_column()
    # The big blind is always twice this, and the smallest bet is one big blind.
    small_blind: Mapped[int] = mapped_column(BigInteger)
    min_buy_in: Mapped[int] = mapped_column(BigInteger)
    max_buy_in: Mapped[int] = mapped_column(BigInteger)
    # How long each turn may take. Empty: no timer.
    turn_seconds: Mapped[int | None] = mapped_column()
    # How the table looks (see Skin in tables.py).
    skin: Mapped[str] = mapped_column(String(20), server_default="green")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set when the table is closed. Only an empty table can be closed.
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Where the dealer button was in the last hand. The next hand moves it on.
    button_seat: Mapped[int | None] = mapped_column()

    creator: Mapped[User] = relationship()
    seats: Mapped[list["PokerSeat"]] = relationship(
        back_populates="table", order_by="PokerSeat.number"
    )


class PokerSeat(Base):
    """A player sitting at a poker table, with their stack (the chips in front of them)."""

    __tablename__ = "poker_seats"
    __table_args__ = (
        CheckConstraint("number BETWEEN 0 AND 8", name="seat_number_0_to_8"),
        CheckConstraint("stack >= 0", name="seat_stack_not_negative"),
        # One seat per person at a table, and one person per seat, while they're sitting.
        Index(
            "one_seat_per_player",
            "table_id",
            "user_id",
            unique=True,
            postgresql_where=text("left_at IS NULL"),
        ),
        Index(
            "one_player_per_seat",
            "table_id",
            "number",
            unique=True,
            postgresql_where=text("left_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    table_id: Mapped[int] = mapped_column(ForeignKey("poker_tables.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    membership_id: Mapped[int] = mapped_column(ForeignKey("memberships.id"))
    # Where they sit, 0 to 8 clockwise. Turns and the dealer button go around in this order.
    number: Mapped[int] = mapped_column()
    stack: Mapped[int] = mapped_column(BigInteger)
    sat_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    left_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    table: Mapped[PokerTable] = relationship(back_populates="seats")
    user: Mapped[User] = relationship()
    membership: Mapped[Membership] = relationship()


class PokerHand(Base):
    """One hand at a poker table. Its state is the plain data of app/poker.py (decision 0030)."""

    __tablename__ = "poker_hands"
    __table_args__ = (
        # One hand at a time per table.
        Index(
            "one_hand_at_a_time",
            "table_id",
            unique=True,
            postgresql_where=text("finished_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    table_id: Mapped[int] = mapped_column(ForeignKey("poker_tables.id"), index=True)
    # 1 for a table's first hand, then 2, 3, ...
    number: Mapped[int] = mapped_column()
    state: Mapped[dict] = mapped_column(JSONB)
    # Which seat row each seat number in the hand belongs to, so a player who leaves and
    # someone new in the same seat never get mixed up.
    seat_ids: Mapped[dict] = mapped_column(JSONB)
    # At the showdown: who someone said won each pot, and who agreed so far.
    # {"by": seat, "winners": [[seats], ...], "confirmed": [seats]}
    claim: Mapped[dict | None] = mapped_column(JSONB)
    # Who dealt it. They tell the app when the cards of each round are out (with a turn timer).
    dealer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # With a turn timer: the round's cards are being dealt, so nobody bets and no time runs yet.
    waiting_for_cards: Mapped[bool] = mapped_column(server_default=text("false"))
    # When the current turn began, for the table's turn timer.
    turn_started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
