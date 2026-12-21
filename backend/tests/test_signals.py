import pytest

from app import signals

NEW_MARKET = {
    "name": "Home",
    "currency_name": "hearts",
    "starting_amount": 100,
    "time_zone": "UTC",
}


@pytest.fixture
def notes(monkeypatch):
    """Records live-update notes instead of sending them: (firebase uid, reason, message).

    `notes.paths` maps each banner message to the page it opens, and `notes.details` to its
    push's extra line.
    """

    class Sent(list):
        paths: dict[str, str] = {}
        details: dict[str, str] = {}

    sent = Sent()
    sent.paths = {}
    sent.details = {}

    def record(
        db, firebase_uids, reason, message="", path="", level="info", topic=None, details=""
    ):
        sent.extend((uid, reason, message) for uid in sorted(set(firebase_uids)))
        if message:
            sent.paths[message] = path
            sent.details[message] = details
            # Every message has a topic, so it can come as a push (decision 0035).
            assert topic is not None, f"No topic for: {message}"

    monkeypatch.setattr(signals, "notify", record)
    return sent


@pytest.fixture
def home(member):
    """Dana's market. Returns (dana, market_id)."""
    dana = member("dana_k")
    return dana, dana.post("/markets", json=NEW_MARKET).json()["id"]


def invite(client, market_id, username):
    return client.post(f"/markets/{market_id}/invites", json={"username": username}).json()


def test_invited_person_gets_a_banner(notes, member, home):
    dana, market_id = home
    member("noa_r")

    invite(dana, market_id, "noa_r")

    assert ("uid-noa_r", "invite", "Dana_K invited you to Home") in notes
    # The market's members see the new open invite too.
    assert ("uid-dana_k", f"market:{market_id}", "") in notes


def test_cancelling_tells_the_invited_person(notes, member, home):
    dana, market_id = home
    member("noa_r")
    invite_id = invite(dana, market_id, "noa_r")["id"]
    notes.clear()

    dana.delete(f"/markets/{market_id}/invites/{invite_id}")

    assert ("uid-noa_r", "invite", "") in notes


def test_members_hear_who_joined_but_not_the_joiner(notes, member, home):
    dana, market_id = home
    noa = member("noa_r")
    invite_id = invite(dana, market_id, "noa_r")["id"]
    notes.clear()

    noa.post(f"/invites/{invite_id}/accept")

    assert notes == [("uid-dana_k", f"market:{market_id}", "Noa_R joined Home")]


def test_leaving_tells_members_and_uninvites(notes, member, home):
    dana, market_id = home
    member("tal_s")
    noa = member("noa_r")
    noa.post(f"/invites/{invite(dana, market_id, 'noa_r')['id']}/accept")
    invite(noa, market_id, "tal_s")
    notes.clear()

    noa.post(f"/markets/{market_id}/leave")

    assert ("uid-tal_s", "invite", "") in notes
    assert ("uid-dana_k", f"market:{market_id}", "Noa_R left Home") in notes
    assert all(uid != "uid-noa_r" for uid, _, _ in notes)


def test_settings_change_tells_members(notes, home):
    dana, market_id = home

    dana.patch(f"/markets/{market_id}", json={"currency_name": "stars"})

    assert ("uid-dana_k", f"market:{market_id}", "") in notes


def test_without_a_key_notes_are_skipped_quietly(db):
    # Tests run without FIREBASE_SERVICE_ACCOUNT, like local development.
    signals.notify(db, ["uid-anyone"], "invite", "hello")


def test_a_failing_note_never_breaks_the_action(monkeypatch, db):
    def broken():
        raise RuntimeError("Firestore is down")

    monkeypatch.setattr(signals, "_client", broken)

    signals.notify(db, ["uid-anyone"], "invite", "hello")


def test_banners_open_the_page_they_are_about(notes, member, home):
    dana, market_id = home
    noa = member("noa_r")
    noa.post(f"/invites/{invite(dana, market_id, 'noa_r')['id']}/accept")
    assert notes.paths["Dana_K invited you to Home"] == "/"
    assert notes.paths["Noa_R joined Home"] == f"/markets/{market_id}"

    product = dana.post(
        f"/markets/{market_id}/products",
        json={"name": "Tea", "coin_mode": "vanish", "price": 5, "sellers": ["noa_r"]},
    ).json()
    proposal = noa.get(f"/markets/{market_id}/proposals").json()[0]
    assert notes.paths["Dana_K asks you to sell Tea"] == (
        f"/markets/{market_id}/proposals/{proposal['id']}"
    )

    terms = {"delivery": "deadline", "duration_seconds": 3600, "refundable": True}
    noa.post(f"/markets/{market_id}/proposals/{proposal['id']}/accept", json=terms)
    assert notes.paths["Noa_R now sells Tea"] == f"/markets/{market_id}/store/{product['id']}"

    offer = dana.get(f"/markets/{market_id}/products/{product['id']}").json()["offers"][0]
    order = dana.post(f"/markets/{market_id}/offers/{offer['id']}/buy").json()
    assert notes.paths["Dana_K bought Tea"] == f"/markets/{market_id}/orders/{order['id']}"


def test_pushes_get_details_for_their_expanded_view(notes, member, home):
    dana, market_id = home
    noa = member("noa_r")
    noa.post(f"/invites/{invite(dana, market_id, 'noa_r')['id']}/accept")
    assert notes.details["Noa_R joined Home"] == ""  # already the whole story

    product = dana.post(
        f"/markets/{market_id}/products",
        json={"name": "Tea", "coin_mode": "to_seller", "price": 5, "sellers": ["noa_r"]},
    ).json()
    proposal = noa.get(f"/markets/{market_id}/proposals").json()[0]
    assert notes.details["Dana_K asks you to sell Tea"].startswith("At 5 hearts. Answer by ")

    terms = {"delivery": "deadline", "duration_seconds": 3600, "refundable": True}
    noa.post(f"/markets/{market_id}/proposals/{proposal['id']}/accept", json=terms)
    offer = dana.get(f"/markets/{market_id}/products/{product['id']}").json()["offers"][0]
    order = dana.post(f"/markets/{market_id}/offers/{offer['id']}/buy").json()
    assert notes.details["Dana_K bought Tea"].startswith("5 hearts. Due ")

    dana.post(f"/markets/{market_id}/orders/{order['id']}/cancel")
    assert notes.details["Dana_K cancelled Tea"] == "Dana_K got back 5 hearts (100%)."


def test_a_missed_deadline_tells_both_sides(notes, member, home, db):
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import update

    from app.models import Order

    dana, market_id = home
    noa = member("noa_r")
    noa.post(f"/invites/{invite(dana, market_id, 'noa_r')['id']}/accept")
    product = dana.post(
        f"/markets/{market_id}/products",
        json={"name": "Tea", "coin_mode": "vanish", "price": 5, "sellers": ["noa_r"]},
    ).json()
    proposal = noa.get(f"/markets/{market_id}/proposals").json()[0]
    terms = {"delivery": "deadline", "duration_seconds": 3600, "refundable": True}
    noa.post(f"/markets/{market_id}/proposals/{proposal['id']}/accept", json=terms)
    offer = dana.get(f"/markets/{market_id}/products/{product['id']}").json()["offers"][0]
    order = dana.post(f"/markets/{market_id}/offers/{offer['id']}/buy").json()
    db.execute(update(Order).values(due_at=datetime.now(UTC) - timedelta(seconds=1)))

    dana.get(f"/markets/{market_id}")

    path = f"/markets/{market_id}/orders/{order['id']}"
    assert ("uid-dana_k", f"market:{market_id}", "The deadline for Tea passed") in notes
    assert ("uid-noa_r", f"market:{market_id}", "You missed the deadline for Tea") in notes
    assert notes.paths["The deadline for Tea passed"] == path
