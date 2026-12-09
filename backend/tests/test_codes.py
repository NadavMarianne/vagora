from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update

from app.config import settings
from app.main import app
from app.models import InviteCode

NEW_MARKET = {
    "name": "Home",
    "currency_name": "hearts",
    "starting_amount": 100,
    "time_zone": "UTC",
}


@pytest.fixture
def home(member):
    """Dana's market, 100 coins to start. Returns (dana, market_id)."""
    dana = member("dana_k")
    market_id = dana.post("/markets", json=NEW_MARKET).json()["id"]
    return dana, market_id


def balance(client, market_id):
    return client.get(f"/markets/{market_id}").json()["my_balance"]


def history(client, market_id):
    entries = client.get(f"/markets/{market_id}/ledger").json()
    return [(e["amount"], e["kind"], e["note"]) for e in entries]


def make_code(client, market_id, **changes):
    body = {"message": "Happy birthday!", "gift": 30, "uses": 1, **changes}
    return client.post(f"/markets/{market_id}/codes", json=body)


def test_creating_a_code_holds_its_gifts(home):
    dana, market_id = home

    response = make_code(dana, market_id, gift=30, uses=2)

    assert response.status_code == 201
    code = response.json()
    assert len(code["code"]) == 9 and code["code"][4] == "-"
    assert code["uses_left"] == 2 and code["status"] == "active"
    assert balance(dana, market_id) == 40
    assert history(dana, market_id)[0] == (-60, "code_held", f"Held for code {code['code']}")


def test_you_cant_hold_more_than_you_have(home):
    dana, market_id = home

    response = make_code(dana, market_id, gift=60, uses=2)

    assert response.status_code == 409
    assert balance(dana, market_id) == 100
    assert dana.get(f"/markets/{market_id}/codes").json() == []


def test_someone_new_joins_and_gets_the_gift(home, member):
    dana, market_id = home
    code = make_code(dana, market_id).json()["code"]
    noa = member("noa_r")

    preview = noa.get(f"/codes/{code}").json()
    used = noa.post(f"/codes/{code.lower().replace('-', ' ')}/use")

    assert preview["market_name"] == "Home"
    assert preview["from_name"] == "Dana_K"
    # The message is a surprise for after it's opened.
    assert "message" not in preview
    assert preview["gift"] == 30 and preview["already_member"] is False
    assert used.status_code == 200
    assert used.json()["joined"] is True and used.json()["market_id"] == market_id
    # The starting amount, plus the gift.
    assert balance(noa, market_id) == 130
    assert history(noa, market_id)[0] == (30, "code_gift", "Gift from Dana_K")
    assert dana.get(f"/markets/{market_id}/codes").json()[0]["status"] == "used_up"


def test_a_member_just_gets_the_gift(home, member):
    dana, market_id = home
    noa = member("noa_r")
    noa.post(f"/codes/{make_code(dana, market_id, gift=0).json()['code']}/use")
    code = make_code(dana, market_id, gift=20).json()["code"]

    assert noa.get(f"/codes/{code}").json()["already_member"] is True
    used = noa.post(f"/codes/{code}/use").json()

    assert used["joined"] is False
    assert balance(noa, market_id) == 120


def test_each_person_once_and_only_as_many_as_its_uses(home, member):
    dana, market_id = home
    code = make_code(dana, market_id, uses=2).json()["code"]
    noa, bo, li = member("noa_r"), member("bo_x"), member("li_y")

    assert noa.post(f"/codes/{code}/use").status_code == 200
    assert noa.post(f"/codes/{code}/use").status_code == 409
    assert bo.post(f"/codes/{code}/use").status_code == 200
    assert li.post(f"/codes/{code}/use").status_code == 410


def test_not_your_own_code(home):
    dana, market_id = home
    code = make_code(dana, market_id).json()["code"]

    assert dana.post(f"/codes/{code}/use").status_code == 400


def test_no_such_code(member):
    assert member("noa_r").get("/codes/AAAA-AAAA").status_code == 404


def test_cancelling_returns_what_wasnt_used(home, member):
    dana, market_id = home
    made = make_code(dana, market_id, gift=10, uses=3).json()
    member("noa_r").post(f"/codes/{made['code']}/use")

    cancelled = dana.post(f"/markets/{market_id}/codes/{made['id']}/cancel").json()

    assert cancelled["status"] == "cancelled" and cancelled["uses_left"] == 0
    assert balance(dana, market_id) == 90
    assert history(dana, market_id)[0] == (20, "code_returned", f"Back from code {made['code']}")
    assert member("bo_x").post(f"/codes/{made['code']}/use").status_code == 410
    # Gone from the list.
    assert dana.get(f"/markets/{market_id}/codes").json() == []


def test_only_the_creator_can_cancel(home, member):
    dana, market_id = home
    made = make_code(dana, market_id, gift=0, uses=2).json()
    noa = member("noa_r")
    noa.post(f"/codes/{made['code']}/use")

    assert noa.post(f"/markets/{market_id}/codes/{made['id']}/cancel").status_code == 404


def test_an_expired_code_returns_its_gifts(db, home, member):
    dana, market_id = home
    made = make_code(dana, market_id, gift=25, uses=2).json()
    db.execute(update(InviteCode).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))

    assert member("noa_r").post(f"/codes/{made['code']}/use").status_code == 410
    assert balance(dana, market_id) == 100
    assert dana.get(f"/markets/{market_id}/codes").json()[0]["status"] == "expired"


@pytest.mark.parametrize(
    "bad",
    [
        {"gift": -1},
        {"uses": 0},
        {"uses": 101},
        {"message": "x" * 501},
        {"expires_in_seconds": 59},
        {"style": "disco"},
    ],
)
def test_bad_codes_are_refused(home, bad):
    dana, market_id = home

    assert make_code(dana, market_id, **bad).status_code == 422


def test_a_hidden_gift_shows_only_once_opened(home, member):
    dana, market_id = home
    made = make_code(dana, market_id, gift=40, show_gift=False).json()
    noa = member("noa_r")

    preview = noa.get(f"/codes/{made['code']}").json()

    assert preview["gift"] is None and preview["has_gift"] is True
    assert noa.post(f"/codes/{made['code']}/use").json()["gift"] == 40


def test_a_code_keeps_its_style(home, member):
    dana, market_id = home
    plain = make_code(dana, market_id).json()
    party = make_code(dana, market_id, style="celebration").json()

    assert plain["style"] == "classic" and party["style"] == "celebration"
    assert member("noa_r").post(f"/codes/{party['code']}/use").json()["style"] == "celebration"


def test_showing_the_gift_can_change(home, member):
    dana, market_id = home
    made = make_code(dana, market_id, gift=40, show_gift=False).json()

    changed = dana.patch(f"/markets/{market_id}/codes/{made['id']}", json={"show_gift": True})

    assert changed.json()["show_gift"] is True
    assert member("noa_r").get(f"/codes/{made['code']}").json()["gift"] == 40


def test_ended_codes_can_be_dismissed(home, member):
    dana, market_id = home
    used_up = make_code(dana, market_id, gift=0).json()
    active = make_code(dana, market_id, gift=0).json()
    member("noa_r").post(f"/codes/{used_up['code']}/use")

    assert dana.post(f"/markets/{market_id}/codes/{active['id']}/dismiss").status_code == 409
    assert dana.post(f"/markets/{market_id}/codes/{used_up['id']}/dismiss").status_code == 200
    assert [c["id"] for c in dana.get(f"/markets/{market_id}/codes").json()] == [active["id"]]


def test_the_link_page_and_app_links():
    client = TestClient(app)
    page = client.get("/join/k7q4-m2xp")
    links = client.get("/.well-known/assetlinks.json").json()

    assert page.status_code == 200
    assert "K7Q4-M2XP" in page.text
    assert "intent://join/K7Q4M2XP#Intent;scheme=vagora;package=com.vagora.app" in page.text
    assert links[0]["target"]["package_name"] == "com.vagora.app"
    # A preview with the app's icon in chats.
    assert 'property="og:image" content="http://testserver/icon.png"' in page.text
    assert client.get("/icon.png").headers["content-type"] == "image/png"


def test_only_a_tap_downloads_the_app(monkeypatch):
    # Opening the page tries the app by itself. If the browser won't open it without a tap, it
    # must land back on the page, not on the download, or people with the app get asked again.
    monkeypatch.setattr(settings, "apk_url", "https://example.com/vagora.apk")
    page = TestClient(app).get("/join/K7Q4M2XP").text
    script = page.split("<script>")[1]
    button = page.split('class="button open"')[1].split(">")[0]

    assert "example.com" not in script
    assert "page%3D1" in script
    assert "example.com%2Fvagora.apk" in button
    assert 'href="https://example.com/vagora.apk">Get the app' in page
