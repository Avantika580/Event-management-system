import os
from uuid import uuid4
from datetime import datetime, UTC, timedelta
from types import SimpleNamespace

import jwt
import psycopg
import pytest
from fastapi.testclient import TestClient
from app.main import app


@pytest.fixture
def cinema(monkeypatch):
    url = os.environ["TEST_DATABASE_URL"]
    secret = "isolated-screening-test-key-for-tokens"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("JWT_SECRET_KEY", secret)
    code = uuid4().hex
    with psycopg.connect(url, autocommit=True) as db, TestClient(app) as client:

        def user(role):
            email = f"{uuid4().hex}@example.com"
            (uid,) = db.execute(
                "INSERT INTO users(email,password_hash,role) VALUES(%s,'unused',%s) RETURNING id",
                (email, role),
            ).fetchone()
            ids.append(uid)
            token = jwt.encode(
                {"sub": str(uid), "exp": datetime.now(UTC) + timedelta(hours=1)},
                secret,
                algorithm="HS256",
            )
            return uid, {"Authorization": f"Bearer {token}"}

        ids = []
        uid, customer = user("customer")
        _, other = user("customer")
        _, admin = user("admin")
        start = datetime.now(UTC) + timedelta(days=7)
        (event,) = db.execute(
            """INSERT INTO events(event_code,name,venue,category,starts_at,ticket_price,seats_available)
            VALUES(%s,'Monsoon Letters','Pune','Drama',%s,200,5) RETURNING id""",
            (code, start),
        ).fetchone()
        try:
            yield SimpleNamespace(
                db=db,
                client=client,
                event=event,
                code=code,
                start=start,
                uid=uid,
                customer=customer,
                other=other,
                admin=admin,
            )
        finally:
            if db.execute("SELECT to_regclass('bookings')").fetchone()[0]:
                db.execute("DELETE FROM bookings WHERE event_id=%s", (event,))
            db.execute("DELETE FROM events WHERE id=%s", (event,))
            db.execute("DELETE FROM users WHERE id=ANY(%s)", (ids,))
