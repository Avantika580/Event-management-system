# Screening Room

Screening Room is a movie ticket booking site for the Incubyte *Event Ticket Booking* TDD kata. Every screening is one event with its own event code, venue, showtime, ticket price and seat count, so two showtimes of the same movie are two separate events. Customers sign up, find a screening, book a number of tickets and cancel before it starts. Admins manage screenings, seats and the "Coming Soon" list.

Seating is general admission: you book a quantity, not a numbered seat. Payments, QR codes and temporary seat holds are out of scope.

**Stack:** FastAPI + psycopg (PostgreSQL 16), JWT login with Argon2 password hashes, React 19 + Vite + Tailwind. Backend tests run against a real PostgreSQL database.

## Screenshots

| | |
|---|---|
| ![Sign in](docs/screenshots/01-login.png) **Sign in** | ![Now Showing](docs/screenshots/02-movies-now-showing.png) **Movies → Now Showing**, with the rotating banner |
| ![Coming Soon](docs/screenshots/03-movies-coming-soon.png) **Movies → Coming Soon** | ![Upcoming Screenings](docs/screenshots/04-upcoming-screenings.png) **Upcoming Screenings**: price, seats left, venue, showtime |
| ![My Bookings](docs/screenshots/05-my-bookings.png) **My Bookings** with cancellation | |

## Ports at a glance

| What | Port | Notes |
|---|---|---|
| FastAPI (local development) | **8001** | `uvicorn app.main:app --reload --port 8001`; API docs at `/docs` |
| Vite dev server | 5173 (Vite default) | `frontend/vite.config.js` proxies every `/api` request to FastAPI on **8001** |
| Docker image | **8001** | Listens on `$PORT`, which defaults to 8001. Render sets `$PORT` itself. |
| PostgreSQL (local container) | 5433 | Mapped to the container's 5432 |

In development, open **http://localhost:5173**. In Docker or on Render the FastAPI server also serves the built frontend, so one address (for example http://localhost:8001) is the whole site.

## Run locally (PowerShell)

You need Docker (or PostgreSQL 16), Python 3.12 or 3.13, and Node.js 22. Run these from the repository root. Choose your own database password and use it in both URLs.

```powershell
# 1. Database. Use separate databases for the app and for tests, because the tests write rows.
docker run --name screening-pg -e POSTGRES_PASSWORD=local_demo_password -e POSTGRES_DB=movie_booking -p 127.0.0.1:5433:5432 -d postgres:16
docker exec screening-pg pg_isready -U postgres          # repeat until it says "accepting connections"
docker exec screening-pg createdb -U postgres movie_booking_test
Get-Content -Raw backend/schema.sql | docker exec -i screening-pg psql -v ON_ERROR_STOP=1 -U postgres -d movie_booking
Get-Content -Raw backend/schema.sql | docker exec -i screening-pg psql -v ON_ERROR_STOP=1 -U postgres -d movie_booking_test

# 2. Backend on port 8001
cd backend
py -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
$env:DATABASE_URL = 'postgresql://postgres:local_demo_password@127.0.0.1:5433/movie_booking'
$env:TEST_DATABASE_URL = 'postgresql://postgres:local_demo_password@127.0.0.1:5433/movie_booking_test'
$env:JWT_SECRET_KEY = (.\.venv\Scripts\python -c "import secrets; print(secrets.token_urlsafe(48))")
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8001
```

In a second terminal:

```powershell
# 3. Frontend (Vite, proxies /api to 8001)
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173 for the app and http://127.0.0.1:8001/docs for the interactive API docs.

**Database encoding.** Create the database as UTF8 (the `postgres:16` image already does). On a `SQL_ASCII` database psycopg returns text as bytes and several tests fail with messages like `b'customer' == 'customer'`.

If you already use a `movie-booking-test-db` container on port 5433, keep it, apply the current `schema.sql` to its test database and create a separate application database there.

## Run with Docker

The root `Dockerfile` builds the React app, then runs FastAPI, which serves both `/api` and the built frontend. On start it runs `backend/scripts/apply_schema.py`, which applies `schema.sql` (safe to repeat). It needs two environment variables: `DATABASE_URL` and `JWT_SECRET_KEY`.

```powershell
docker build -t screening-room .
docker run --rm -p 8001:8001 `
  -e DATABASE_URL="postgresql://postgres:local_demo_password@host.docker.internal:5433/movie_booking" `
  -e JWT_SECRET_KEY="replace-with-a-long-random-string" `
  screening-room
```

Then open http://localhost:8001. `host.docker.internal` reaches the Postgres container above from Docker Desktop. Use your own host name if the database lives elsewhere.

The image is built for deployment too. `render.yaml` describes a Render web service plus a Render PostgreSQL database, with `JWT_SECRET_KEY` generated for you. On Render choose **New → Blueprint** and select the repository.

## Create an admin account

Public registration always creates a **customer**. Create an admin from the `backend` folder, with `DATABASE_URL` set to the database you want to change:

```powershell
cd backend
.\.venv\Scripts\python scripts/create_admin.py
```

It asks for an email and a password (entered twice, hidden), hashes the password with Argon2 and inserts a user with the `admin` role. It refuses an email that already exists. In a Docker or Render shell the command is `python scripts/create_admin.py`.

To promote an existing account instead:

```sql
UPDATE users SET role = 'admin' WHERE email = 'manager@example.test';
```

Sign out and back in so the new role is picked up, then open **Manage**.

## Try a screening

1. As the admin, open **Manage** and create a future screening with 5 seats at ₹200.
2. Register a second (customer) account, search for the movie and book two tickets.
3. **My Bookings** shows the original ₹400 total. Cancelling before showtime restores both tickets.

## Showtimes: the IST rule (frontend only)

Screenings are stored as UTC timestamps (`TIMESTAMPTZ`). The interface always enters and shows times in **India Standard Time (UTC+05:30)**, whatever time zone the browser is set to.

- A showtime must start between **08:00 and 19:00 IST**, inclusive. Anything else, an impossible date such as 30 Feb, or a malformed time is rejected by the form.
- **This window is enforced only in the React frontend** (`frontend/src/screenings.mjs`). The API does not check it, so a screening created through `/docs`, a script or older data can fall outside it. The interface still displays that screening correctly in IST. For example 20:30 UTC is shown as 2:00 AM the next day.
- Date filters on the API use **UTC calendar dates**, so a show at 00:30 IST belongs to the previous UTC date.

The rule has its own tests: `node --test tests/screenings.test.mjs` in `frontend/`.

## Banner overrides

The rotating banner at the top of **Movies** uses a *landscape* image. This is separate from the portrait poster on each card. The banner for a movie is chosen in this order:

1. **A banner uploaded in the admin form** (field "Landscape banner (optional)"). The file must be a JPG, PNG or WebP, up to 8 MB, and wider than it is tall. It is stored **in that browser's IndexedDB**, keyed by the movie title (ignoring case and extra spaces). It is **not sent to the server**, so other browsers and other visitors never see it, and clearing site data removes it.
2. **A built-in banner**, matched by title: Interstellar uses `frontend/public/art/interstellar-banner.png`. Aadi Anant, Ramayan/Ramayana, Eetha and King use files in `frontend/public/banners/`.
3. **No banner.** The hero falls back to the title's portrait poster. Golmaal 5 shows a text marquee.

To make a banner available to everyone, add the image to `frontend/public/banners/`, add its title to the `supplied` map in `frontend/src/Landscape.jsx`, and redeploy. `golmaal-5.webp` is already in that folder but is **not listed in `supplied`**, so it is not used yet.

Portrait posters are different: they are uploaded through the admin form, saved to `backend/movie-posters/` and served from `/api/poster?title=...`. On Docker or Render that folder is part of the container's disk, so posters uploaded after deployment are lost when the service redeploys. Commit posters you want to keep.

## API

| Route | Behavior |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | Create a customer; sign in and get a 30-minute bearer token and the account role |
| `GET /api/events` | List upcoming screenings in showtime order |
| `GET /api/events/search` | Combine name, venue, category, `date_from`, `date_to`, `min_price`, `max_price` |
| `POST /api/events` | Admin creates a screening |
| `POST /api/events/{id}/book` | Book a whole number of tickets with `{"tickets": 2}` |
| `GET /api/bookings/me` | The caller's confirmed and cancelled bookings |
| `POST /api/bookings/{id}/cancel` | Owner cancels once, before showtime |
| `POST /api/events/{id}/add-seats` | Admin adds inventory with `{"seats": 5}` |
| `PUT /api/events/{id}` | Admin edits code, name, venue, category, showtime and price |
| `DELETE /api/events/{id}` | Admin deletes a screening that has no booking history |
| `GET`, `POST /api/coming-soon`, `DELETE /api/coming-soon/{id}` | Anyone signed in lists "Coming Soon" movies; admins add or remove them |
| `GET /api/poster?title=` | The saved portrait poster for a title, or `204` if there is none |

Booking locks the screening row, checks the showtime and availability, subtracts the tickets and saves the original unit price and total in one transaction. Cancellation locks the booking and the screening before restoring seats. Foreign keys keep booking history even after cancellation. Errors use `401` for authentication, `403` for permissions or ownership, `404` for missing records, `409` for state conflicts and `422` for invalid input. Scheduling a movie that is in Coming Soon removes it from that list.

## Tests

```powershell
cd backend
.\.venv\Scripts\python -m pytest -q          # needs TEST_DATABASE_URL, see above
cd ..\frontend
node --test tests/screenings.test.mjs        # IST window and venue text
```

Latest run: **31 backend tests and 3 frontend tests passed**. See [`docs/test-report.txt`](docs/test-report.txt) for the environment, the list of tests and what was *not* covered. [`docs/tdd-log.md`](docs/tdd-log.md) maps the Git history to Red → Green cycles.

## My AI Usage

Three AI tools were used. Their chat records are in [`prompts/`](prompts/); the index there says which sessions are still to be added.

**ChatGPT** planned the kata approach and wrote the handoff in `prompts/project-handoff.txt`, which fixed the test-first method, the API rules and the order of work. It helped with the first backend cycles: registration, login, event listing, admin-only creation and search by name and venue. Those commits were made under my Git identity and carry a `Co-authored-by: ChatGPT` trailer.

**Codex** (19 commits, all on 11 Dec 2026) took over the backend from the search filters onward, then the first React interface. Each backend step is a `test:` commit followed by a `feat:` commit, listed in full in [`docs/tdd-log.md`](docs/tdd-log.md):

- combined category, date and price search (`f73672c`, `8f5ef7c`)
- booking two tickets with the original price saved, then the transactional booking with rejected quantities, started shows and a two-customer race (`44a57cf`, `ee95949`, `f9f7426`)
- private booking history (`345f86b`, `253b31d`)
- owner-only cancellation before showtime with seats restored once (`cd00086`, `5520b6d`)
- admin seat increments, screening edits and guarded deletes (`356357c`, `445a307`, `5b77bf4`, `c47b865`, `51a6eee`, `5cee99e`)
- returning the account role at login (`2f74f03`, `4c5caae`)
- the React screening and booking flows and the first cinematic catalog redesign (`f2c96c3`, `16725e7`)

**Claude** (Anthropic) reviewed screenshots of the interface for creativity, appearance, responsiveness and usability. It wrote the Docker and Render deployment files, ran the test suites against a fresh PostgreSQL 16 and the production build, and rewrote this README, the test report and the TDD log. It did not write the original backend, and it did not run the app in a browser or build the Docker image itself.

Two limits on this record. First, the later interface work (Coming Soon previews, posters, banner overrides, the IST showtime window, the spotlight carousel and their tests) is not committed yet, so Git cannot say which tool produced it. Commit it, and add the chat sessions behind it to `prompts/`. Second, an AI summary is not the original conversation, so only the exported chats or share links count as the record.

What this project taught me, in one line: a successful booking response proves little by itself. Reading the saved values through a second database connection, and racing two customers for one seat, turns "it seems to work" into something a test can check.

## Credits

The visual direction draws on Neal Hampton's [Daily UI #025 TV App](https://dribbble.com/shots/5837867-Daily-UI-025-TV-App). The catalog uses AI-generated genre artwork, a per-screening Book button and a separate quantity confirmation panel.
