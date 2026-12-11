def test_add_seats(cinema):
    c = cinema
    path = f"/api/events/{c.event}/add-seats"
    assert c.client.post(path, headers=c.customer, json={"seats": 2}).status_code == 403
    for value in (0, -1, 0.5, True):
        assert (
            c.client.post(path, headers=c.admin, json={"seats": value}).status_code
            == 422
        )
    response = c.client.post(path, headers=c.admin, json={"seats": 3})
    assert response.status_code == 200
    assert c.db.execute(
        "SELECT seats_available FROM events WHERE id=%s", (c.event,)
    ).fetchone() == (8,)


def test_edit_keeps_code_and_booking_total_and_rejects_collision(cinema):
    c = cinema
    path = f"/api/events/{c.event}"
    c.client.post(
        path + "/book", headers=c.customer, json={"tickets": 2}
    ).raise_for_status()
    body = dict(
        event_code=c.code,
        name="Updated",
        category="Comedy",
        venue="Mumbai",
        starts_at=c.start.isoformat(),
        ticket_price=250,
    )
    assert c.client.put(path, headers=c.customer, json=body).status_code == 403
    assert c.client.put(path, headers=c.admin, json=body).status_code == 200
    second = c.client.post(
        "/api/events",
        headers=c.admin,
        json={**body, "event_code": c.code + "2", "seats_available": 5},
    ).json()
    try:
        assert (
            c.client.put(
                path,
                headers=c.admin,
                json={**body, "event_code": second["event_code"], "name": "Lost"},
            ).status_code
            == 409
        )
        assert c.db.execute(
            "SELECT name,event_code,seats_available FROM events WHERE id=%s", (c.event,)
        ).fetchone() == ("Updated", c.code, 3)
        assert c.db.execute(
            "SELECT total FROM bookings WHERE event_id=%s", (c.event,)
        ).fetchone() == (400,)
    finally:
        c.db.execute("DELETE FROM events WHERE id=%s", (second["id"],))


def test_delete_unbooked_screening(cinema):
    c = cinema
    path = f"/api/events/{c.event}"
    assert c.client.delete(path, headers=c.customer).status_code == 403
    assert c.client.delete(path, headers=c.admin).status_code == 204
    assert c.client.delete(path, headers=c.admin).status_code == 404


def test_delete_preserves_confirmed_and_cancelled_history(cinema):
    c = cinema
    path = f"/api/events/{c.event}"
    bid = c.client.post(path + "/book", headers=c.customer, json={"tickets": 1}).json()[
        "id"
    ]
    assert c.client.delete(path, headers=c.admin).status_code == 409
    c.client.post(f"/api/bookings/{bid}/cancel", headers=c.customer).raise_for_status()
    assert c.client.delete(path, headers=c.admin).status_code == 409
    assert c.client.get("/api/bookings/me", headers=c.customer).json()[0]["id"] == bid
