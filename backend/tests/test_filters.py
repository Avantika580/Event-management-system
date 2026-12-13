from datetime import timedelta


def test_combined_filters_and_inclusive_bounds(cinema):
    c = cinema
    day = (c.start + timedelta(hours=5, minutes=30)).date()
    params = dict(
        name="soon",
        venue="Pune",
        category="drama",
        date_from=day,
        date_to=day,
        min_price="200",
        max_price="200",
    )

    def matches(filters):
        response = c.client.get(
            "/api/events/search", params=filters, headers=c.customer
        )
        assert response.status_code == 200
        return c.event in [event["id"] for event in response.json()]

    assert matches(params)
    for key, value in dict(
        category="Comedy",
        date_from=day + timedelta(days=1),
        date_to=day - timedelta(days=1),
        min_price="201",
        max_price="199",
    ).items():
        assert not matches({key: value})


def test_midnight_india_is_next_date(cinema):
    c = cinema
    start = c.start.replace(hour=18, minute=30, second=0, microsecond=0)
    c.db.execute("UPDATE events SET starts_at=%s WHERE id=%s", (start, c.event))
    for day, expected in [(start.date(), False), (start.date()+timedelta(days=1), True)]:
        response = c.client.get("/api/events/search", headers=c.customer,
                                params={"date_from":day, "date_to":day})
        assert response.status_code == 200
        assert any(row["id"] == c.event for row in response.json()) is expected
