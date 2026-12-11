import os
from datetime import UTC, datetime, timedelta

import jwt
import psycopg
from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, SecretStr
from pwdlib import PasswordHash
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg.rows import dict_row


app = FastAPI(title="Movie Ticket Booking")
password_hasher = PasswordHash.recommended()


class RegisterRequest(BaseModel):
    email: str
    password: SecretStr


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register_customer(request: RegisterRequest):
    email = request.email.strip().lower()
    password_hash = password_hasher.hash(request.password.get_secret_value())

    with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
        customer = connection.execute(
            """
            INSERT INTO users (email, password_hash)
            VALUES (%s, %s)
            ON CONFLICT (email) DO NOTHING
            RETURNING id, role
            """,
            (email, password_hash),
        ).fetchone()

    if customer is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered.",
        )

    customer_id, role = customer
    return {"id": customer_id, "email": email, "role": role}

@app.post("/api/auth/login")
def login_customer(request: RegisterRequest):
    email = request.email.strip().lower()

    with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
        customer = connection.execute(
            "SELECT id, password_hash FROM users WHERE email = %s",
            (email,),
        ).fetchone()

    if customer is None:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    customer_id, stored_hash = customer
    if not password_hasher.verify(request.password.get_secret_value(), stored_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    expires_in = 30 * 60
    token = jwt.encode(
        {
            "sub": str(customer_id),
            "exp": datetime.now(UTC) + timedelta(seconds=expires_in),
        },
        os.environ["JWT_SECRET_KEY"],
        algorithm="HS256",
    )

    return {"access_token": token, "token_type": "bearer", "expires_in": expires_in}

bearer_scheme = HTTPBearer(auto_error=False)


def require_customer_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> int:
    unauthorized = HTTPException(
        status_code=401,
        detail="A valid login token is required.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if credentials is None:
        raise unauthorized

    try:
        payload = jwt.decode(
            credentials.credentials,
            os.environ["JWT_SECRET_KEY"],
            algorithms=["HS256"],
            options={"require": ["exp", "sub"]},
        )
        return int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise unauthorized from None



@app.get("/api/events", dependencies=[Depends(require_customer_id)])
def list_upcoming_events():
    with psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row) as connection:
        return connection.execute(
            "SELECT * FROM events WHERE starts_at > NOW() ORDER BY starts_at, id"
        ).fetchall()