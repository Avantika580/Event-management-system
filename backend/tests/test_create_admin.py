import os
from uuid import uuid4

import psycopg
from pwdlib import PasswordHash

from scripts import create_admin


def test_create_admin_account(monkeypatch):
    db_url = os.environ["TEST_DATABASE_URL"]
    monkeypatch.setenv("DATABASE_URL", db_url)

    email = f"admin-{uuid4().hex}@example.com"
    password = "AdminTest123!"

    try:
        create_admin.create_admin(email, password)

        with psycopg.connect(db_url) as connection:
            admin = connection.execute(
                """
                SELECT role, password_hash
                FROM users
                WHERE email = %s
                """,
                (email,),
            ).fetchone()

        assert admin is not None
        assert admin[0] == "admin"
        assert PasswordHash.recommended().verify(password, admin[1])

    finally:
        with psycopg.connect(db_url) as connection:
            connection.execute(
                "DELETE FROM users WHERE email = %s",
                (email,),
            )