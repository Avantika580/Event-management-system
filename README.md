# Screening Room

A general-admission movie ticket booking system for the Incubyte Event Ticket Booking TDD kata. Each screening has its own event code, venue, showtime, price and inventory. The React interface uses the FastAPI service for every booking and admin action.

![Upcoming screenings](docs/screenings.png)
![My bookings](docs/bookings.png)

## Run locally with PowerShell

Install PostgreSQL 16 (or Docker), Python 3.12 or 3.13, and Node.js 22. Start separate application and test databases. The following commands set up a fresh local demo from the repository root. Choose your own database password and use the same value in the connection URLs.

~~~powershell
docker run --name screening-pg -e POSTGRES_PASSWORD=local_demo_password -e POSTGRES_DB=movie_booking -p 127.0.0.1:5433:5432 -d postgres:16
# Wait until pg_isready reports accepting connections
docker exec screening-pg pg_isready -U postgres
docker exec screening-pg createdb -U postgres movie_booking_test
Get-Content -Raw backend/schema.sql | docker exec -i screening-pg psql -v ON_ERROR_STOP=1 -U postgres -d movie_booking
Get-Content -Raw backend/schema.sql | docker exec -i screening-pg psql -v ON_ERROR_STOP=1 -U postgres -d movie_booking_test
cd backend
py -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
$env:DATABASE_URL = 'postgresql://postgres:local_demo_password@127.0.0.1:5433/movie_booking'
$env:TEST_DATABASE_URL = 'postgresql://postgres:local_demo_password@127.0.0.1:5433/movie_booking_test'
$env:JWT_SECRET_KEY = (.\.venv\Scripts\python -c "import secrets; print(secrets.token_urlsafe(48))")
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\python -m uvicorn app.main:app --reload
~~~

If you already use the movie-booking-test-db container on port 5433, keep that container and apply the current schema to its test database. Create a separate application database there or choose another free host port for the demo container. Use a dedicated test database because the tests write records.

In a second terminal, from the project root:

~~~powershell
cd frontend
npm ci
npm run dev
~~~

Open http://localhost:5173 for the application and http://127.0.0.1:8000/docs for interactive API documentation. Vite proxies /api to port 8000. Run npm run build in frontend for a production build. Serve the build with /api routed to FastAPI.

## Try a screening

Register a demo manager in the app. Public registration always creates a customer. For the local demo, promote that specific email in the application database:

~~~sql
UPDATE users SET role = 'admin' WHERE email = 'manager@example.test';
~~~

Sign out and sign in again, open Manage, and create a future screening with 5 seats at ₹200. Register a second account, search for the screening, and book two tickets. My bookings shows the ₹400 original total. Cancellation before showtime restores both tickets. The date filters use UTC calendar dates. Showtime entry and display use the browser’s local time zone.

## API

| Route | Behavior |
|---|---|
| POST /api/auth/register, POST /api/auth/login | Create a customer and obtain a 30-minute bearer token |
| GET /api/events | List upcoming screenings in showtime order |
| GET /api/events/search | Combine name, venue, category, date_from, date_to, min_price and max_price |
| POST /api/events | Admin creates a screening |
| POST /api/events/{id}/book | Book a positive integer quantity with {"tickets": 2} |
| GET /api/bookings/me | List the caller’s confirmed and cancelled bookings |
| POST /api/bookings/{id}/cancel | Owner cancels once before showtime |
| POST /api/events/{id}/add-seats | Admin increments inventory with {"seats": 5} |
| PUT /api/events/{id} | Admin replaces event code, name, venue, category, showtime and ticket price |
| DELETE /api/events/{id} | Admin deletes a screening with no booking history |

Booking locks the screening row, checks the showtime and availability, subtracts tickets and saves the original unit price and total in one transaction. Cancellation locks the booking and screening before restoring inventory. PostgreSQL foreign keys preserve history even after cancellation. API errors use 401 for authentication, 403 for permissions, 404 for missing records, 409 for state conflicts and 422 for invalid input.

## My AI Usage

ChatGPT and Codex assisted with test design, implementation, debugging, the interface and documentation. The continuation began by running all nine existing tests. API features were developed through failing tests and passing implementations, with additional regression tests for already-working behavior. See the Git history and docs/test-report.txt.

One lesson from this implementation is that a successful booking response alone cannot establish inventory correctness. Checking persisted values through a second database connection and racing two customers for one seat makes that assumption testable. The author should add her own reflection before submission.

The prompts folder contains the supplied handoff. Original conversation exports or public share links are still required for each AI session. Add them before submitting.

The visual direction draws on Neal Hampton’s [Daily UI #025 TV App](https://dribbble.com/shots/5837867-Daily-UI-025-TV-App). The catalog uses original AI-generated genre artwork, a per-screening Book control, and a separate quantity confirmation panel.
