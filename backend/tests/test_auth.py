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