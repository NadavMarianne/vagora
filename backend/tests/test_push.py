import json
from types import SimpleNamespace

import pytest
from firebase_admin import messaging
from sqlalchemy import select

from app import signals
from app.models import PushToken
from app.push import wants

NEW_MARKET = {
    "name": "Home",
    "currency_name": "hearts",
    "starting_amount": 100,
    "time_zone": "UTC",
    "transfers_enabled": True,
}


@pytest.fixture
def home(member):
    """Dana and Noa in a market where sending is on. Returns (dana, noa, id)."""
    dana, noa = member("dana_k"), member("noa_r")
    market_id = dana.post("/markets", json=NEW_MARKET).json()["id"]
    invite = dana.post(f"/markets/{market_id}/invites", json={"username": "noa_r"}).json()
    noa.post(f"/invites/{invite['id']}/accept")
    return dana, noa, market_id


@pytest.fixture
def sent(monkeypatch):
    """Pretends Firebase is set up and keeps every push "sent", instead of sending it."""
    pushes: list[messaging.Message] = []
    gone: set[str] = set()

    def send_each(messages, app=None):
        pushes.extend(messages)
        answers = [
            SimpleNamespace(
                exception=messaging.UnregisteredError("gone") if m.token in gone else None
            )
            for m in messages
        ]
        return SimpleNamespace(responses=answers)

    monkeypatch.setattr(signals, "_app", lambda: object())
    monkeypatch.setattr(signals, "_client", lambda: None)
    monkeypatch.setattr(messaging, "send_each", send_each)
    return SimpleNamespace(pushes=pushes, gone=gone)


def test_everything_pushes_until_you_choose(member):
    dana = member("dana_k")

    assert dana.get("/push/settings").json() == {
        "orders": "everything",
        "store": "everything",
        "coins": "everything",
        "members": "everything",
    }


def test_choosing_how_much_a_topic_pushes(member):
    dana = member("dana_k")

    dana.patch("/push/settings", json={"orders": "important"})
    response = dana.patch("/push/settings", json={"coins": "off"})

    assert response.status_code == 200
    assert response.json() == {
        "orders": "important",
        "store": "everything",
        "coins": "off",
        "members": "everything",
    }
    assert dana.get("/push/settings").json() == response.json()


def test_only_known_choices(member):
    dana = member("dana_k")

    assert dana.patch("/push/settings", json={"orders": "loud"}).status_code == 422
    assert dana.patch("/push/settings", json={"games": "off"}).status_code == 422


@pytest.mark.parametrize(
    ("choice", "info", "warning", "critical"),
    [
        ("everything", True, True, True),
        ("important", False, True, True),
        ("urgent", False, False, True),
        ("off", False, False, False),
    ],
)
def test_each_choice_and_color(choice, info, warning, critical):
    levels = {"orders": choice}

    assert wants(levels, "orders", "info") is info
    assert wants(levels, "orders", "good") is info  # green counts like blue
    assert wants(levels, "orders", "warning") is warning
    assert wants(levels, "orders", "critical") is critical
    # Other topics keep pushing everything.
    assert wants(levels, "store", "info") is True


def test_a_phone_moves_to_whoever_logs_in_on_it(member, db):
    dana, noa = member("dana_k"), member("noa_r")

    assert dana.put("/push/token", json={"token": "phone-1"}).status_code == 204
    dana.put("/push/token", json={"token": "phone-1"})  # saved again: still one
    noa.put("/push/token", json={"token": "phone-1"})

    assert db.scalars(select(PushToken.token)).all() == ["phone-1"]
    # Dana can't remove it any more: it's Noa's now.
    dana.post("/push/token/remove", json={"token": "phone-1"})
    assert db.scalar(select(PushToken.token)) == "phone-1"
    noa.post("/push/token/remove", json={"token": "phone-1"})
    assert db.scalar(select(PushToken.token)) is None


def test_coins_sent_push_to_the_receivers_phone(home, sent):
    dana, noa, market_id = home
    noa.put("/push/token", json={"token": "noa-phone"})
    dana.put("/push/token", json={"token": "dana-phone"})

    dana.post(f"/markets/{market_id}/send", json={"to": "noa_r", "amount": 5, "note": "Thanks"})

    assert [p.token for p in sent.pushes] == ["noa-phone"]
    data = sent.pushes[0].data
    assert data["title"] == "Home"  # the market's name
    assert data["message"] == "Dana_K sent you 5 hearts: Thanks"
    assert data["color"] == "#4ADE80"  # green, like in the app
    assert data["threadIdentifier"] == f"market:{market_id}"  # stacks with the market's others
    assert data["path"] == f"/markets/{market_id}"
    assert json.loads(data["body"])["path"] == f"/markets/{market_id}"
    # The saved notification, so tapping the push marks it read.
    saved = noa.get("/notifications").json()[0]
    assert sent.pushes[0].data["id"] == str(saved["id"])


def test_a_muted_topic_doesnt_push_but_stays_in_the_list(home, sent):
    dana, noa, market_id = home
    noa.put("/push/token", json={"token": "noa-phone"})
    noa.patch("/push/settings", json={"coins": "important"})  # green "coins received" is below

    dana.post(f"/markets/{market_id}/send", json={"to": "noa_r", "amount": 5})

    assert sent.pushes == []
    assert noa.get("/notifications").json()[0]["message"] == "Dana_K sent you 5 hearts"


def test_every_phone_of_a_person_gets_it(home, sent):
    dana, noa, market_id = home
    noa.put("/push/token", json={"token": "noa-phone"})
    noa.put("/push/token", json={"token": "noa-tablet"})

    dana.post(f"/markets/{market_id}/send", json={"to": "noa_r", "amount": 5})

    assert sorted(p.token for p in sent.pushes) == ["noa-phone", "noa-tablet"]


def test_a_phone_that_is_gone_is_forgotten(home, sent, db):
    dana, noa, market_id = home
    noa.put("/push/token", json={"token": "old-phone"})
    noa.put("/push/token", json={"token": "noa-phone"})
    sent.gone.add("old-phone")

    dana.post(f"/markets/{market_id}/send", json={"to": "noa_r", "amount": 5})

    assert db.scalars(select(PushToken.token)).all() == ["noa-phone"]


def test_no_push_for_silent_refreshes(home, sent):
    dana, noa, market_id = home
    dana.put("/push/token", json={"token": "dana-phone"})

    # Removing your own coins only refreshes your screens: no message, so no push.
    dana.post(f"/markets/{market_id}/remove", json={"amount": 5})

    assert sent.pushes == []


def test_a_test_push_says_what_happened(member, sent):
    dana = member("dana_k")

    assert dana.post("/push/test").json()["lines"][0].startswith("This server doesn't know")

    dana.put("/push/token", json={"token": "dana-phone"})
    dana.put("/push/token", json={"token": "old-phone"})
    sent.gone.add("old-phone")

    assert dana.post("/push/test").json()["lines"] == [
        "Phone 1: sent.",
        "Phone 2: UnregisteredError: gone",
    ]
    assert [p.token for p in sent.pushes] == ["dana-phone", "old-phone"]
    # The app is open when you press the button, so the test push is one the app can show.
    shown = sent.pushes[0].android.notification
    assert shown.title == "Vagora"
    assert shown.channel_id == "default"


def test_news_outside_a_market_is_titled_vagora(member, sent):
    dana, noa = member("dana_k"), member("noa_r")
    noa.put("/push/token", json={"token": "noa-phone"})
    market_id = dana.post("/markets", json=NEW_MARKET).json()["id"]

    dana.post(f"/markets/{market_id}/invites", json={"username": "noa_r"})

    data = sent.pushes[0].data
    assert data["title"] == "Vagora"
    assert data["message"] == "Dana_K invited you to Home"
    assert data["color"] == "#A78BFA"  # info
    assert data["threadIdentifier"] == "vagora"
    # Real news is data only, so it can stack in a group (and stays quiet while the app is open).
    assert sent.pushes[0].android.notification is None
