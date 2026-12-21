"""Live updates: tells people's apps that something changed for them (decision 0020).

For each person there's one small note in Firestore, `signals/{firebase uid}`. The backend
rewrites it when something changes for them, and their app, listening to it, reloads what's on
screen at once. The note only says *that* something changed; the real data stays in our database.

Notes are best effort: if one fails to send, the action itself still succeeds, and the app
catches up the next time it loads a screen.

A message with a topic also goes to people's phones as a push notification, if their choices for
that topic allow it (decision 0035, app/push.py). Pushes are best effort too.
"""

import json
import logging
from collections.abc import Iterable
from functools import cache
from typing import Literal

import firebase_admin
from firebase_admin import credentials, firestore, messaging
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Market, Membership, Notification, PushToken, User
from app.push import Topic, wants

log = logging.getLogger(__name__)

# How important a message is. The app colors it to match:
# "critical" red (disputes, cancellations, refusals), "warning" orange (missed or expired
# deadlines), "good" green (done, paid, a new seller), and "info" blue (everything else).
Level = Literal["info", "good", "warning", "critical"]


@cache
def _app():
    """The Firebase connection, or None when no key is set (tests and local development)."""
    if not settings.firebase_service_account:
        log.info("FIREBASE_SERVICE_ACCOUNT isn't set, so live updates and pushes are off.")
        return None
    key = json.loads(settings.firebase_service_account)
    return firebase_admin.initialize_app(credentials.Certificate(key), name="signals")


@cache
def _client():
    """The Firestore client, or None when no key is set."""
    app = _app()
    return None if app is None else firestore.client(app)


def notify(
    db: Session,
    firebase_uids: Iterable[str],
    reason: str,
    message: str = "",
    path: str = "",
    level: Level = "info",
    topic: Topic | None = None,
) -> None:
    """Tells these people's apps that something changed.

    `reason` says what, like "invite" or "market:12". `message` is shown as a banner when set,
    and tapping the banner opens `path`, the app page it's about, like "/markets/12/orders/3".
    A message is also saved in each person's notifications list, so it's there later even if
    their app was closed. With a `topic`, a message also goes to their phones as a push, as much
    as each person's choices for that topic allow. Call this after the action itself was committed.
    """
    uids = set(firebase_uids)
    if not uids:
        return
    ids = save(db, uids, message, path, level) if message else {}
    if message and topic:
        push(db, uids, message, path, level, topic, ids, reason)
    try:
        client = _client()
        if client is None:
            return
        batch = client.batch()
        for uid in uids:
            note = {
                "at": firestore.SERVER_TIMESTAMP,
                "reason": reason,
                "message": message,
                "path": path,
                "level": level,
                # The saved notification, so tapping the banner can mark it read.
                "id": ids.get(uid),
            }
            batch.set(client.collection("signals").document(uid), note)
        batch.commit(timeout=5)
    except Exception:
        log.exception("Couldn't send live updates (%s).", reason)


def save(db: Session, uids: set[str], message: str, path: str, level: Level) -> dict[str, int]:
    """Saves a notification for each of these people. Returns each one's ID by Firebase ID."""
    try:
        users = db.scalars(select(User).where(User.firebase_uid.in_(uids))).all()
        saved = {
            u.firebase_uid: Notification(
                user_id=u.id, message=message[:200], path=path[:200], level=level
            )
            for u in users
        }
        db.add_all(saved.values())
        db.commit()
        return {uid: n.id for uid, n in saved.items()}
    except SQLAlchemyError:
        db.rollback()
        log.exception("Couldn't save notifications.")
        return {}


def phones_for(db: Session, uids: set[str], topic: Topic, level: Level) -> list[tuple[str, str]]:
    """The phones a push goes to: (Firebase ID, phone address) for each phone of each person whose
    choices for this topic allow a message of this color."""
    rows = db.execute(
        select(User.firebase_uid, User.push_levels, PushToken.token)
        .join(PushToken, PushToken.user_id == User.id)
        .where(User.firebase_uid.in_(uids))
    ).all()
    return [(uid, token) for uid, levels, token in rows if wants(levels, topic, level)]


# Each level's color, as in the app's default look (frontend/src/lib/themes.ts, "night").
LEVEL_COLOR: dict[str, str] = {
    "info": "#A78BFA",
    "good": "#4ADE80",
    "warning": "#F59E0B",
    "critical": "#F87171",
}


def push_message(
    token: str,
    title: str,
    text: str,
    level: str,
    group: str,
    data: dict[str, str],
    shown_while_open: bool = False,
) -> messaging.Message:
    """One push, sent as data that the app's notifications library turns into a notification
    itself (expo-notifications reads these fields). That lets pushes stack in a group per market,
    which Firebase's ready-made notifications can't do. Expanding one shows the whole text.

    The library never shows data pushes while the app is open. shown_while_open adds a ready-made
    notification too, which the app is asked about and can show (the test push needs that)."""
    shown = None
    if shown_while_open:
        shown = messaging.AndroidNotification(
            title=title, body=text, color=LEVEL_COLOR[level], channel_id="default"
        )
    return messaging.Message(
        token=token,
        data={
            "title": title,
            "message": text,
            "color": LEVEL_COLOR[level],
            "channelId": "default",
            # The group: pushes with the same one stack together, with a summary line.
            "threadIdentifier": group,
            # What the app gets when it's tapped (as the notification's data).
            "body": json.dumps(data),
            **data,
        },
        # Delivered right away, even if the phone is resting.
        android=messaging.AndroidConfig(priority="high", notification=shown),
    )


def push_title(db: Session, reason: str) -> str:
    """A push's title: the market's name for news in a market, or "Vagora"."""
    if reason.startswith("market:") and reason.removeprefix("market:").isdigit():
        name = db.scalar(
            select(Market.name).where(Market.id == int(reason.removeprefix("market:")))
        )
        if name:
            return name
    return "Vagora"


def push(
    db: Session,
    uids: set[str],
    message: str,
    path: str,
    level: Level,
    topic: Topic,
    ids: dict[str, int],
    reason: str = "",
) -> None:
    """Sends a message to these people's phones as a push. Tapping it opens `path`.

    Its title is the market it's about (from a reason like "market:12"), or "Vagora" for things
    outside a market, like invites. Expanding it shows the whole message. Its icon takes the
    message's color, like in the app.
    """
    try:
        phones = phones_for(db, uids, topic, level)
        app = _app()
        if not phones or app is None:
            return
        title = push_title(db, reason)
        # One group per market; everything outside a market stacks together.
        group = reason if reason.startswith("market:") else "vagora"
        pushes = [
            # For the app: what to open, and which saved notification to mark read.
            push_message(
                token, title, message, level, group, {"path": path, "id": str(ids.get(uid, ""))}
            )
            for uid, token in phones
        ]
        answer = messaging.send_each(pushes, app=app)
        # Phones that are gone (the app was removed, or the address changed) are forgotten.
        gone = [
            token
            for (_, token), sent in zip(phones, answer.responses, strict=True)
            if isinstance(
                sent.exception, messaging.UnregisteredError | messaging.SenderIdMismatchError
            )
        ]
        if gone:
            db.execute(delete(PushToken).where(PushToken.token.in_(gone)))
            db.commit()
    except Exception:
        db.rollback()
        log.exception("Couldn't send push notifications.")


def test_push(db: Session, user: User) -> list[str]:
    """Sends a test push to each of this person's phones. Returns what happened, in plain words,
    so the app can show it (Settings → Notifications → Send a test notification)."""
    tokens = list(
        db.scalars(
            select(PushToken.token).where(PushToken.user_id == user.id).order_by(PushToken.id)
        )
    )
    if not tokens:
        return [
            "This server doesn't know any phone of yours yet. Open the app and allow notifications."
        ]
    app = _app()
    if app is None:
        return ["Push notifications are off on this server (no Firebase key)."]
    pushes = [
        push_message(
            token,
            "Vagora",
            "This is a test notification. It works!",
            "good",
            "vagora",
            # "test" lets it show even while the app is open.
            {"path": "/settings", "id": "", "test": "1"},
            shown_while_open=True,
        )
        for token in tokens
    ]
    try:
        answer = messaging.send_each(pushes, app=app)
    except Exception as error:
        log.exception("Couldn't send a test push.")
        return [f"Firebase refused: {error}"]
    report, gone = [], []
    for number, (token, sent) in enumerate(zip(tokens, answer.responses, strict=True), start=1):
        if sent.exception is None:
            report.append(f"Phone {number}: sent.")
        else:
            report.append(f"Phone {number}: {type(sent.exception).__name__}: {sent.exception}")
            if isinstance(
                sent.exception, messaging.UnregisteredError | messaging.SenderIdMismatchError
            ):
                gone.append(token)
    if gone:
        db.execute(delete(PushToken).where(PushToken.token.in_(gone)))
        db.commit()
    return report


def market_members(db: Session, market_id: int) -> list[str]:
    """The Firebase IDs of everyone currently in a market."""
    return list(
        db.scalars(
            select(User.firebase_uid)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.market_id == market_id, Membership.left_at.is_(None))
        )
    )


def notify_market(
    db: Session,
    market_id: int,
    message: str = "",
    but: User | None = None,
    path: str = "",
    topic: Topic | None = None,
) -> None:
    """Tells everyone in a market that something in it changed.

    `but` leaves out the person who made the change, so they get no banner about their own action.
    The banner opens `path`, or the market's page if there's none.
    """
    members = market_members(db, market_id)
    if but is not None:
        members = [uid for uid in members if uid != but.firebase_uid]
    notify(
        db, members, f"market:{market_id}", message, path or f"/markets/{market_id}", topic=topic
    )


def announce_new_version() -> bool:
    """Tells every open app that a new version is out, so it updates right away (decision 0029).

    One shared note, `app/version`, that every logged-in app listens to. Returns False when live
    updates are off. Unlike other notes, a failure here is raised, so the release can retry.
    """
    client = _client()
    if client is None:
        return False
    client.collection("app").document("version").set({"at": firestore.SERVER_TIMESTAMP}, timeout=5)
    return True
