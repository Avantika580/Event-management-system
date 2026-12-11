from fastapi.testclient import TestClient

from app.main import app


def test_register_returns_201_for_new_customer():
    with TestClient(app) as client:
        response = client.post(
            "/api/auth/register",
            json={
                "email": "customer@example.com",
                "password": "ExamplePass123!",
            },
        )

    assert response.status_code == 201