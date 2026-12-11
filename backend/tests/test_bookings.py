from decimal import Decimal


def book(c, tickets=2, headers=None):
    return c.client.post(f"/api/events/{c.event}/book", json={"tickets": tickets}, headers=headers or c.customer)


def seats(c):
    return c.db.execute("SELECT seats_available FROM events WHERE id=%s", (c.event,)).fetchone()[0]


def test_confirm_and_persist_booking(cinema):
    c = cinema
    response = book(c)
    assert response.status_code == 201
    assert seats(c) == 3
    row = c.db.execute("""SELECT user_id,event_id,tickets,unit_price,total,status,booked_at
                         FROM bookings WHERE id=%s""", (response.json()["id"],)).fetchone()
    assert row[:-1] == (c.uid, c.event, 2, Decimal("200"), Decimal("400"), "confirmed")
    assert row[-1] is not None
