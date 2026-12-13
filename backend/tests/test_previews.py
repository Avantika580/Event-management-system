from uuid import uuid4

from app import main

URL = "/api/coming-soon"


def test_preview_permissions(cinema):
    assert cinema.client.get(URL).status_code == 401
    data = {"name": "Sample", "category": "Drama", "poster_jpeg": "abc"}
    assert cinema.client.post(URL, headers=cinema.customer, json=data).status_code == 403
    assert cinema.client.delete(URL + "/1", headers=cinema.customer).status_code == 403


def test_preview_becomes_scheduled(cinema, monkeypatch, tmp_path):
    poster = tmp_path / "poster.jpg"
    monkeypatch.setattr(main, "poster_file", lambda title: poster)
    c = cinema
    name = "Test " + uuid4().hex
    data = {"name": name, "category": "Drama", "poster_jpeg": "/9j/2Q=="}

    def visible():
        result = c.client.get(URL, headers=c.customer)
        assert result.status_code == 200
        return any(row["name"] == name for row in result.json())

    try:
        result = c.client.post(URL, headers=c.admin, json=data)
        assert result.status_code == 201
        assert visible() and poster.exists()
        assert c.client.post(URL, headers=c.admin, json=data).status_code == 409
        show = dict(name=name, category="Drama", event_code=name, venue="Pune",
                    starts_at=c.start.isoformat(), ticket_price=150, seats_available=10)
        assert c.client.post("/api/events", headers=c.admin, json=show).status_code == 201
        assert not visible()
        assert c.client.post(URL, headers=c.admin, json=data).status_code == 409
        assert poster.exists()
    finally:
        c.db.execute("DELETE FROM events WHERE event_code=%s", (name,))
        if c.db.execute("SELECT to_regclass('coming_soon')").fetchone()[0]:
            c.db.execute("DELETE FROM coming_soon WHERE name=%s", (name,))
