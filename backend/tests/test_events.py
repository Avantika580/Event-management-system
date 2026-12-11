from fastapi.testclient import TestClient

from app.main import app
import os
from uuid import uuid4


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