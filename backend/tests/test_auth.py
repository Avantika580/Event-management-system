import os
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from pwdlib import PasswordHash

from app.main import app


def test_register_saves_customer_and_returns_201(monkeypatch):
    test_db_url = os.environ["TEST_DATABASE_URL"]
    monkeypatch.setenv("DATABASE_URL", test_db_url)

    email = f"customer-{uuid4().hex}@example.com"
    password = "ExamplePass123!"

    with TestClient(app) as client:
        response = client.post(
            "/api/auth/register",
            json={"email": email, "password": password},
        )

    assert response.status_code == 201

    with psycopg.connect(test_db_url) as connection:
        customer = connection.execute(
            "SELECT role, password_hash FROM users WHERE email = %s",
            (email,),
        ).fetchone()

    assert customer is not None
    role, stored_hash = customer
    assert role == "customer"
    assert PasswordHash.recommended().verify(password, stored_hash)

def test_register_duplicate_email_returns_409_and_keeps_one_customer(monkeypatch):
    test_db_url = os.environ["TEST_DATABASE_URL"]
    monkeypatch.setenv("DATABASE_URL", test_db_url)

    email = f"customer-{uuid4().hex}@example.com"
    payload = {"email": email, "password": "ExamplePass123!"}

    with TestClient(app, raise_server_exceptions=False) as client:
        first = client.post("/api/auth/register", json=payload)
        second = client.post("/api/auth/register", json=payload)

    assert first.status_code == 201
    assert second.status_code == 409
    assert second.json()["detail"] == "Email already registered."

    with psycopg.connect(test_db_url) as connection:
        count = connection.execute(
            "SELECT COUNT(*) FROM users WHERE email = %s",
            (email,),
        ).fetchone()[0]

    assert count == 1

def test_login_returns_access_token_for_valid_credentials(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-signing-key-for-login-tests")

    credentials = {
        "email": f"customer-{uuid4().hex}@example.com",
        "password": "ExamplePass123!",
    }

    with TestClient(app) as client:
        registration = client.post("/api/auth/register", json=credentials)
        assert registration.status_code == 201

        response = client.post("/api/auth/login", json=credentials)

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert isinstance(body["access_token"], str)
    assert body["access_token"].strip()    

def test_login_returns_role_and_rejects_wrong_password(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    monkeypatch.setenv("JWT_SECRET_KEY", "local-test-secret-for-authentication")
    credentials = {"email": f"{uuid4().hex}@example.com", "password": "screening-demo"}
    with TestClient(app) as client:
        client.post("/api/auth/register", json=credentials).raise_for_status()
        assert client.post("/api/auth/login", json={**credentials,"password":"wrong"}).status_code == 401
        assert client.post("/api/auth/login", json=credentials).json()["role"] == "customer"
