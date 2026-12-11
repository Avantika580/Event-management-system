from fastapi.testclient import TestClient

from app.main import app


def test_list_events_without_token_returns_401():
    with TestClient(app) as client:
        response = client.get("/api/events")

    assert response.status_code == 401