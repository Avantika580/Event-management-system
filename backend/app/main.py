import os
from datetime import UTC, date, datetime, timedelta

import jwt
import psycopg
from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, SecretStr
from pwdlib import PasswordHash
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg.rows import dict_row
from decimal import Decimal

from pydantic import AwareDatetime, Field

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
            "SELECT id, password_hash, role FROM users WHERE email = %s",
            (email,),
        ).fetchone()

    if customer is None:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    customer_id, stored_hash, role = customer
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

    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": expires_in,
        "role": role,
    }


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
    with psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row
    ) as connection:
        return connection.execute(
            "SELECT * FROM events WHERE starts_at > NOW() ORDER BY starts_at, id"
        ).fetchall()


class ScreeningDetails(BaseModel):
    event_code: str = Field(min_length=1)
    name: str = Field(min_length=1)
    venue: str = Field(min_length=1)
    category: str = Field(min_length=1)
    starts_at: AwareDatetime
    ticket_price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)


class ScreeningCreate(ScreeningDetails):
    seats_available: int = Field(strict=True, ge=0, le=2147483647)


def require_admin(customer_id: int = Depends(require_customer_id)):
    with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
        user = connection.execute(
            "SELECT role FROM users WHERE id = %s",
            (customer_id,),
        ).fetchone()

    if user is None:
        raise HTTPException(
            status_code=401,
            detail="User no longer exists.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user[0] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required.")


@app.post("/api/events", status_code=201, dependencies=[Depends(require_admin)])
def create_screening(screening: ScreeningCreate):
    with psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row
    ) as connection:
        event = connection.execute(
            """
            INSERT INTO events
                (event_code, name, venue, category, starts_at, ticket_price, seats_available)
            VALUES
                (%(event_code)s, %(name)s, %(venue)s, %(category)s,
                 %(starts_at)s, %(ticket_price)s, %(seats_available)s)
            ON CONFLICT (event_code) DO NOTHING
            RETURNING *
            """,
            screening.model_dump(),
        ).fetchone()

    if event is None:
        raise HTTPException(status_code=409, detail="Event code already in use.")

    return event


@app.get("/api/events/search", dependencies=[Depends(require_customer_id)])
def search_events(
    name: str | None = None,
    venue: str | None = None,
    category: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    min_price: Decimal | None = None,
    max_price: Decimal | None = None,
):
    conditions = ["starts_at > NOW()"]
    values = []

    if name:
        conditions.append("strpos(lower(name), lower(%s)) > 0")
        values.append(name)

    if venue:
        conditions.append("lower(venue) = lower(%s)")
        values.append(venue)

    for value, clause in (
        (category, "lower(category) = lower(%s)"),
        (date_from, "(starts_at AT TIME ZONE 'UTC')::date >= %s"),
        (date_to, "(starts_at AT TIME ZONE 'UTC')::date <= %s"),
        (min_price, "ticket_price >= %s"),
        (max_price, "ticket_price <= %s"),
    ):
        if value is not None:
            conditions.append(clause)
            values.append(value)

    query = (
        "SELECT * FROM events WHERE "
        + " AND ".join(conditions)
        + " ORDER BY starts_at, id"
    )

    with psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row
    ) as connection:
        return connection.execute(query, values).fetchall()


class TicketQuantity(BaseModel):
    tickets: int = Field(strict=True, ge=1, le=2147483647)


def database():
    return psycopg.connect(os.environ["DATABASE_URL"], row_factory=dict_row)


@app.post("/api/events/{event_id}/book", status_code=201)
def book_event(
    event_id: int, request: TicketQuantity, user_id: int = Depends(require_customer_id)
):
    with database() as db:
        event = db.execute(
            "SELECT * FROM events WHERE id=%s FOR UPDATE", (event_id,)
        ).fetchone()
        if not event:
            raise HTTPException(404, "Screening does not exist.")
        if event["starts_at"] <= datetime.now(UTC):
            raise HTTPException(409, "Screening has started.")
        if event["seats_available"] < request.tickets:
            raise HTTPException(409, "Insufficient tickets available.")
        db.execute(
            "UPDATE events SET seats_available=seats_available-%s WHERE id=%s",
            (request.tickets, event_id),
        )
        price = event["ticket_price"]
        return db.execute(
            """INSERT INTO bookings(user_id,event_id,tickets,unit_price,total)
                             VALUES(%s,%s,%s,%s,%s) RETURNING *""",
            (user_id, event_id, request.tickets, price, price * request.tickets),
        ).fetchone()


@app.get("/api/bookings/me")
def my_bookings(user_id: int = Depends(require_customer_id)):
    with database() as db:
        return db.execute(
            """SELECT b.*, e.name, e.venue, e.starts_at FROM bookings b
                             JOIN events e ON e.id=b.event_id WHERE b.user_id=%s
                             ORDER BY b.booked_at DESC,b.id DESC""",
            (user_id,),
        ).fetchall()


@app.post("/api/bookings/{booking_id}/cancel")
def cancel_booking(booking_id: int, user_id: int = Depends(require_customer_id)):
    with database() as db:
        booking = db.execute(
            "SELECT * FROM bookings WHERE id=%s FOR UPDATE", (booking_id,)
        ).fetchone()
        if not booking:
            raise HTTPException(404, "Booking does not exist.")
        if booking["user_id"] != user_id:
            raise HTTPException(403, "This booking belongs to another customer.")
        event = db.execute(
            "SELECT starts_at FROM events WHERE id=%s FOR UPDATE",
            (booking["event_id"],),
        ).fetchone()
        if booking["status"] == "cancelled" or event["starts_at"] <= datetime.now(UTC):
            raise HTTPException(409, "This booking can no longer be cancelled.")
        db.execute(
            "UPDATE events SET seats_available=seats_available+%s WHERE id=%s",
            (booking["tickets"], booking["event_id"]),
        )
        return db.execute(
            "UPDATE bookings SET status='cancelled' WHERE id=%s RETURNING *",
            (booking_id,),
        ).fetchone()


class SeatIncrement(BaseModel):
    seats: int = Field(strict=True, gt=0, le=2147483647)


def existing_event(event):
    if not event:
        raise HTTPException(404, "Screening does not exist.")
    return event


@app.post("/api/events/{event_id}/add-seats", dependencies=[Depends(require_admin)])
def add_seats(event_id: int, request: SeatIncrement):
    with database() as db:
        try:
            event = db.execute(
                "UPDATE events SET seats_available=seats_available+%s WHERE id=%s RETURNING *",
                (request.seats, event_id),
            ).fetchone()
        except psycopg.errors.NumericValueOutOfRange:
            raise HTTPException(409, "Seat count exceeds capacity.") from None
        return existing_event(event)


@app.put("/api/events/{event_id}", dependencies=[Depends(require_admin)])
def update_event(event_id: int, request: ScreeningDetails):
    with database() as db:
        try:
            event = db.execute(
                """UPDATE events SET event_code=%(event_code)s,name=%(name)s,
                                category=%(category)s,venue=%(venue)s,starts_at=%(starts_at)s,
                                ticket_price=%(ticket_price)s WHERE id=%(id)s RETURNING *""",
                {**request.model_dump(), "id": event_id},
            ).fetchone()
        except psycopg.errors.UniqueViolation:
            raise HTTPException(409, "Event code already in use.") from None
        return existing_event(event)


@app.delete(
    "/api/events/{event_id}", status_code=204, dependencies=[Depends(require_admin)]
)
def delete_event(event_id: int):
    with database() as db:
        try:
            event = db.execute(
                "DELETE FROM events WHERE id=%s RETURNING id", (event_id,)
            ).fetchone()
        except psycopg.errors.ForeignKeyViolation:
            raise HTTPException(
                409, "Booking history exists for this screening."
            ) from None
        existing_event(event)
