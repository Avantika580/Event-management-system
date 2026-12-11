import os

import psycopg
from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, SecretStr
from pwdlib import PasswordHash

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