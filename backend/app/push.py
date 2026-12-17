"""Push notifications: messages that reach your phone even when the app is closed (decision 0035).

Every message in your notifications list can also come as a push. Each message has a topic, and
for each topic you choose how much pushes: everything, only important (orange and red), only
urgent (red), or nothing. Your choices are kept here, so they apply on every phone you log into.
Muting a topic only stops the push: the message is still in your notifications list.

The sending itself is in app/signals.py, next to the live updates, and uses the same Firebase key.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import delete, select

from app.models import PushToken
from app.users import CurrentUser, DbSession

router = APIRouter(prefix="/push", tags=["push"])

# What a message is about, in the order the app shows them.
Topic = Literal["orders", "store", "coins", "members"]
TOPICS: tuple[Topic, ...] = ("orders", "store", "coins", "members")

# How much a topic pushes, from the most to nothing.
Choice = Literal["everything", "important", "urgent", "off"]

# How important each color is, and the least each choice pushes. Green and blue count the same.
LEVEL_RANK = {"info": 0, "good": 0, "warning": 1, "critical": 2}
CHOICE_LEAST = {"everything": 0, "important": 1, "urgent": 2, "off": 3}


def wants(push_levels: dict[str, str], topic: str, level: str) -> bool:
    """Whether someone with these choices gets a push for a message of this topic and color."""
    choice = push_levels.get(topic, "everything")
    return LEVEL_RANK.get(level, 0) >= CHOICE_LEAST.get(choice, 0)


Token = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class TokenIn(BaseModel):
    token: Token


class PushSettings(BaseModel):
    orders: Choice = "everything"
    store: Choice = "everything"
    coins: Choice = "everything"
    members: Choice = "everything"


class PushSettingsUpdate(BaseModel):
    """Topics to change. Leave out the ones that stay the same."""

    # An unknown topic is a mistake, not something to ignore.
    model_config = ConfigDict(extra="forbid")

    orders: Choice | None = None
    store: Choice | None = None
    coins: Choice | None = None
    members: Choice | None = None


@router.put("/token", status_code=status.HTTP_204_NO_CONTENT)
def save_token(body: TokenIn, user: CurrentUser, db: DbSession) -> None:
    """This phone gets your push notifications. If it was someone else's, it's yours now."""
    phone = db.scalar(select(PushToken).where(PushToken.token == body.token))
    if phone is None:
        db.add(PushToken(user_id=user.id, token=body.token))
    else:
        phone.user_id = user.id
    db.commit()


@router.post("/token/remove", status_code=status.HTTP_204_NO_CONTENT)
def remove_token(body: TokenIn, user: CurrentUser, db: DbSession) -> None:
    """This phone stops getting your push notifications, like when you log out."""
    db.execute(delete(PushToken).where(PushToken.token == body.token, PushToken.user_id == user.id))
    db.commit()


@router.get("/settings")
def get_settings(user: CurrentUser) -> PushSettings:
    """How much each topic pushes to you."""
    return PushSettings(**{t: c for t, c in user.push_levels.items() if t in TOPICS})


@router.patch("/settings")
def change_settings(changes: PushSettingsUpdate, user: CurrentUser, db: DbSession) -> PushSettings:
    """Changes how much some topics push to you."""
    # A new dict, so the database sees the change.
    user.push_levels = {**user.push_levels, **changes.model_dump(exclude_none=True)}
    db.commit()
    return get_settings(user)


class TestReport(BaseModel):
    # What happened, one line per phone (or one line saying why nothing was sent).
    lines: list[str]


@router.post("/test")
def send_test(user: CurrentUser, db: DbSession) -> TestReport:
    """Sends a test push to each of your phones, and says what happened."""
    from app import signals  # here, since signals uses this module

    return TestReport(lines=signals.test_push(db, user))
