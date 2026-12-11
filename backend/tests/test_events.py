from fastapi.testclient import TestClient

from app.main import app
import os
from uuid import uuid4
import psycopg
from datetime import UTC, datetime, timedelta

import jwt


def test_list_events_without_token_returns_401():
    with TestClient(app) as client:
        response = client.get("/api/events")

    assert response.status_code == 401

def test_logged_in_customer_can_list_events(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-signing-key-for-login-tests")

    credentials = {
        "email": f"customer-{uuid4().hex}@example.com",
        "password": "ExamplePass123!",
    }

    with TestClient(app) as client:
        registration = client.post("/api/auth/register", json=credentials)
        assert registration.status_code == 201

        login = client.post("/api/auth/login", json=credentials)
        assert login.status_code == 200
        token = login.json()["access_token"]

        response = client.get(
            "/api/events",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 200
    assert isinstance(response.json(), list)   

def test_list_events_includes_future_screening_and_excludes_past_one(monkeypatch):
    import jwt
    from datetime import UTC, datetime, timedelta

    db_url = os.environ["TEST_DATABASE_URL"]
    secret = "test-only-signing-key-for-login-tests"
    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("JWT_SECRET_KEY", secret)

    token = jwt.encode(
        {"sub": "1", "exp": datetime.now(UTC) + timedelta(minutes=5)},
        secret,
        algorithm="HS256",
    )

    suffix = uuid4().hex
    future_code = f"FUTURE-{suffix}"
    past_code = f"PAST-{suffix}"

    with psycopg.connect(db_url) as connection:
        connection.execute(
            """
            INSERT INTO events
                (event_code, name, venue, category, starts_at, ticket_price, seats_available)
            VALUES
                (%s, 'Evening Show', 'Screen 1', 'Drama', now() + interval '1 day', 200, 50),
                (%s, 'Earlier Show', 'Screen 2', 'Comedy', now() - interval '1 day', 150, 30)
            """,
            (future_code, past_code),
        )

    try:
        with TestClient(app) as client:
            response = client.get(
                "/api/events",
                headers={"Authorization": f"Bearer {token}"},
            )

        assert response.status_code == 200
        returned_codes = [event["event_code"] for event in response.json()]
        assert future_code in returned_codes
        assert past_code not in returned_codes
    finally:
        with psycopg.connect(db_url) as connection:
            connection.execute(
                "DELETE FROM events WHERE event_code IN (%s, %s)",
                (future_code, past_code),
            )  

def test_customer_cannot_create_screening(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-signing-key-for-login-tests")
    credentials = {
        "email": f"customer-{uuid4().hex}@example.com",
        "password": "ExamplePass123!",
    }

    with TestClient(app) as client:
        assert client.post("/api/auth/register", json=credentials).status_code == 201
        login = client.post("/api/auth/login", json=credentials)
        assert login.status_code == 200

        response = client.post(
            "/api/events",
            headers={"Authorization": f"Bearer {login.json()['access_token']}"},
            json={
                "event_code": f"SHOW-{uuid4().hex}",
                "name": "Evening Show",
                "venue": "Screen 1",
                "category": "Drama",
                "starts_at": "2099-01-01T18:00:00Z",
                "ticket_price": 200,
                "seats_available": 50,
            },
        )

    assert response.status_code == 403              

def test_admin_can_create_screening(monkeypatch):
    db_url = os.environ["TEST_DATABASE_URL"]
    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-signing-key-for-login-tests")

    email = f"admin-{uuid4().hex}@example.com"
    credentials = {"email": email, "password": "ExamplePass123!"}
    screening = {
        "event_code": f"SHOW-{uuid4().hex}",
        "name": "Evening Show",
        "venue": "Screen 1",
        "category": "Drama",
        "starts_at": "2099-01-01T18:00:00Z",
        "ticket_price": 200,
        "seats_available": 50,
    }

    try:
        with TestClient(app) as client:
            registration = client.post("/api/auth/register", json=credentials)
            assert registration.status_code == 201

            with psycopg.connect(db_url) as connection:
                connection.execute(
                    "UPDATE users SET role = 'admin' WHERE email = %s",
                    (email,),
                )

            login = client.post("/api/auth/login", json=credentials)
            assert login.status_code == 200

            response = client.post(
                "/api/events",
                headers={"Authorization": f"Bearer {login.json()['access_token']}"},
                json=screening,
            )

            duplicate = client.post(
                "/api/events",
                headers={"Authorization": f"Bearer {login.json()['access_token']}"},
                json={**screening, "seats_available": 10},
            )

            assert duplicate.status_code == 409
            assert duplicate.json()["detail"] == "Event code already in use."

        assert response.status_code == 201
        event_id = response.json()["id"]

        with psycopg.connect(db_url) as connection:
            saved = connection.execute(
                "SELECT event_code, ticket_price, seats_available FROM events WHERE id = %s",
                (event_id,),
            ).fetchone()

        assert saved == (screening["event_code"], 200, 50)
    finally:
        with psycopg.connect(db_url) as connection:
            connection.execute(
                "DELETE FROM events WHERE event_code = %s", (screening["event_code"],)
            )
            connection.execute("DELETE FROM users WHERE email = %s", (email,))

def test_search_events_by_name_or_venue(monkeypatch):
    

    db_url = os.environ["TEST_DATABASE_URL"]
    secret = "test-only-signing-key-for-login-tests"
    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("JWT_SECRET_KEY", secret)

    token = jwt.encode(
        {"sub": "1", "exp": datetime.now(UTC) + timedelta(minutes=5)},
        secret,
        algorithm="HS256",
    )

    suffix = uuid4().hex
    movie_name = f"Evening Express {suffix}"
    matching_code = f"MATCH-{suffix}"
    other_code = f"OTHER-{suffix}"

    with psycopg.connect(db_url) as connection:
        connection.execute(
            """
            INSERT INTO events
                (event_code, name, venue, category, starts_at, ticket_price, seats_available)
            VALUES
                (%s, %s, 'Screen 1', 'Drama', now() + interval '1 day', 200, 50),
                (%s, 'Morning Train', 'Screen 2', 'Drama', now() + interval '1 day', 200, 50)
            """,
            (matching_code, movie_name, other_code),
        )

    try:
        with TestClient(app) as client:
            response = client.get(
                "/api/events/search",
                params={"name": movie_name},
                headers={"Authorization": f"Bearer {token}"},
            )

        assert response.status_code == 200
        assert [event["event_code"] for event in response.json()] == [matching_code]
    finally:
        with psycopg.connect(db_url) as connection:
            connection.execute(
                "DELETE FROM events WHERE event_code IN (%s, %s)",
                (matching_code, other_code),
            ) 
            
            venue_response = client.get(
                "/api/events/search",
                params={"venue": "Screen 1"},
                headers={"Authorization": f"Bearer {token}"},
            )

        assert venue_response.status_code == 200
        venue_codes = [event["event_code"] for event in venue_response.json()]
        assert matching_code in venue_codes
        assert other_code not in venue_codes                       