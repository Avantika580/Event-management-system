from decimal import Decimal


def book(c, tickets=2, headers=None):
    return c.client.post(
        f"/api/events/{c.event}/book",
        json={"tickets": tickets},
        headers=headers or c.customer,
    )


def seats(c):
    return c.db.execute(
        "SELECT seats_available FROM events WHERE id=%s", (c.event,)
    ).fetchone()[0]


def test_confirm_and_persist_booking(cinema):
    c = cinema
    response = book(c)
    assert response.status_code == 201
    assert seats(c) == 3
    row = c.db.execute(
        """SELECT user_id,event_id,tickets,unit_price,total,status,booked_at
                         FROM bookings WHERE id=%s""",
        (response.json()["id"],),
    ).fetchone()
    assert row[:-1] == (c.uid, c.event, 2, Decimal("200"), Decimal("400"), "confirmed")
    assert row[-1] is not None


import pytest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier


@pytest.mark.parametrize(
    "quantity,code",
    [(0, 422), (-1, 422), (1.5, 422), (True, 422), ("2", 422), (6, 409)],
)
def test_reject_without_changes(cinema, quantity, code):
    c = cinema
    assert book(c, quantity).status_code == code
    assert seats(c) == 5
    assert c.db.execute(
        "SELECT count(*) FROM bookings WHERE event_id=%s", (c.event,)
    ).fetchone() == (0,)


def test_started_screening(cinema):
    c = cinema
    c.db.execute("UPDATE events SET starts_at=NOW() WHERE id=%s", (c.event,))
    assert book(c).status_code == 409
    assert seats(c) == 5
    assert c.db.execute(
        "SELECT count(*) FROM bookings WHERE event_id=%s", (c.event,)
    ).fetchone() == (0,)


def test_two_customers_last_ticket(cinema):
    c = cinema
    c.db.execute("UPDATE events SET seats_available=1 WHERE id=%s", (c.event,))
    ready = Barrier(2)

    def compete(headers):
        ready.wait(timeout=5)
        return book(c, 1, headers).status_code

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(compete, [c.customer, c.other])) == [201, 409]
    assert seats(c) == 0
    assert c.db.execute(
        "SELECT count(*) FROM bookings WHERE event_id=%s", (c.event,)
    ).fetchone() == (1,)


def test_history_is_private_and_keeps_total(cinema):
    c = cinema
    booking = book(c).json()
    c.db.execute("UPDATE events SET ticket_price=300 WHERE id=%s", (c.event,))
    mine = c.client.get("/api/bookings/me", headers=c.customer)
    assert mine.status_code == 200
    assert [(b["id"], Decimal(str(b["total"]))) for b in mine.json()] == [
        (booking["id"], 400)
    ]
    assert c.client.get("/api/bookings/me", headers=c.other).json() == []


def test_cancel_once_by_owner_before_start(cinema):
    c = cinema
    path = f"/api/bookings/{book(c).json()['id']}/cancel"
    assert c.client.post(path, headers=c.other).status_code == 403
    assert seats(c) == 3
    assert c.client.post(path, headers=c.customer).status_code == 200
    assert c.client.post(path, headers=c.customer).status_code == 409
    assert seats(c) == 5
    assert (
        c.client.get("/api/bookings/me", headers=c.customer).json()[0]["status"]
        == "cancelled"
    )


def test_late_cancel_keeps_booking(cinema):
    c = cinema
    bid = book(c).json()["id"]
    c.db.execute("UPDATE events SET starts_at=NOW() WHERE id=%s", (c.event,))
    assert (
        c.client.post(f"/api/bookings/{bid}/cancel", headers=c.customer).status_code
        == 409
    )
    assert seats(c) == 3
    assert c.db.execute(
        "SELECT status FROM bookings WHERE id=%s", (bid,)
    ).fetchone() == ("confirmed",)
