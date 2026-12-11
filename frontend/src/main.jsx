import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const money = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);
const showtime = (date) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
const started = (e) => Date.parse(e.starts_at) <= Date.now();
const fields = (form) => Object.fromEntries(new FormData(form));
const searchFields = [
  ["name", "Movie", "search"],
  ["venue", "Venue", "text"],
  ["category", "Genre", "text"],
  ["date_from", "From (UTC)", "date"],
  ["date_to", "Through (UTC)", "date"],
  ["min_price", "Min ₹", "number"],
  ["max_price", "Max ₹", "number"],
];

function App() {
  const [user, setUser] = useState(() =>
    JSON.parse(sessionStorage.getItem("session") || "null"),
  );
  const [register, setRegister] = useState(false),
    [page, setPage] = useState("Screenings");
  const [events, setEvents] = useState([]),
    [bookings, setBookings] = useState([]),
    [selected, select] = useState(null);
  const [filters, setFilters] = useState(""),
    [revision, refresh] = useState(0),
    [qty, setQty] = useState(1);
  const [message, report] = useState(""),
    [busy, lock] = useState(false),
    [loaded, ready] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  function logout() {
    setRegister(false);
    ready(false);
    sessionStorage.removeItem("session");
    setUser(null);
    setPage("Screenings");
    setBookings([]);
    setEvents([]);
    select(null);
    setFilters("");
    report("");
  }
  async function api(path, method = "GET", body) {
    const response = await fetch("/api" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(user ? { Authorization: "Bearer " + user.access_token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const data = await response.json();
      if (response.status === 401 && user) logout();
      throw Error(
        Array.isArray(data.detail)
          ? data.detail.map((d) => d.loc.at(-1) + " " + d.msg).join(", ")
          : data.detail,
      );
    }
    return response.status === 204 ? null : response.json();
  }
  useEffect(() => {
    if (!user) return;
    let active = true;
    ready(false);
    const history = page === "My bookings";
    api(
      history
        ? "/bookings/me"
        : "/events/search?" + (page === "Screenings" ? filters : ""),
    )
      .then((data) => {
        if (!active) return;
        if (history) setBookings(data);
        else {
          setEvents(data);
          select((id) => (data.some((e) => e.id === id) ? id : data[0]?.id));
        }
        ready(true);
      })
      .catch((e) => {
        if (active) report(e.message);
      });
    return () => {
      active = false;
    };
  }, [user, page, filters, revision]);
  async function run(fn) {
    if (busy) return;
    lock(true);
    report("");
    try {
      await fn();
    } catch (e) {
      report(e.message);
    } finally {
      lock(false);
    }
  }
  function changePage(p) {
    if (p !== page) ready(false);
    setPage(p);
    report("");
    setQty(1);
  }
  async function auth(e) {
    e.preventDefault();
    const body = fields(e.currentTarget);
    await run(async () => {
      if (register) await api("/auth/register", "POST", body);
      const account = await api("/auth/login", "POST", body);
      sessionStorage.setItem("session", JSON.stringify(account));
      setUser(account);
    });
  }
  const selectedEvent = events.find((e) => e.id === selected);
  async function change(path, method, body, success) {
    await run(async () => {
      try {
        await api(path, method, body);
        report(success);
        setQty(1);
      } finally {
        refresh((n) => n + 1);
      }
    });
  }
  return (
    <>
      <header>
        <div className="brand">
          Screening Room<span>●</span>
        </div>
        {user && (
          <nav>
            {[
              "Screenings",
              "My bookings",
              ...(user.role === "admin" ? ["Manage"] : []),
            ].map((p) => (
              <button
                key={p}
                aria-current={p === page ? "page" : undefined}
                onClick={() => changePage(p)}
              >
                {p}
              </button>
            ))}
            <button onClick={logout}>Sign out</button>
          </nav>
        )}
      </header>
      <main>
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {!user ? (
          <section className="auth">
            <p className="eyebrow">Screening Room</p>
            <h1>{register ? "Create account" : "Sign in"}</h1>
            <form onSubmit={auth}>
              <label>
                Email
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  name="password"
                  autoComplete={register ? "new-password" : "current-password"}
                  required
                />
              </label>
              <button className="primary" disabled={busy}>
                {register ? "Register and sign in" : "Sign in"}
              </button>
            </form>
            <button
              className="link"
              onClick={() => {
                setRegister(!register);
                report("");
              }}
            >
              {register ? "Already registered? Sign in" : "Create an account"}
            </button>
          </section>
        ) : (
          <>
            <h1>
              {page === "Screenings"
                ? "Upcoming screenings"
                : page === "Manage"
                  ? "Manage screenings"
                  : page}
            </h1>
            {page === "Screenings" && (
              <details className="filter-bar"><summary>Search &amp; filters</summary><form
                className="filters"
                onSubmit={(e) => {
                  e.preventDefault();
                  setFilters(
                    new URLSearchParams(
                      Object.entries(fields(e.currentTarget)).filter(
                        ([, v]) => v,
                      ),
                    ).toString(),
                  );
                  setQty(1);
                  report("");
                }}
              >
                {searchFields.map(([name, label, type]) => (
                  <label key={name}>
                    {label}
                    <input
                      name={name}
                      type={type}
                      placeholder={type === "date" ? "" : "Any"}
                      step={type === "number" ? ".01" : undefined}
                    />
                  </label>
                ))}
                <button>Search</button>
              </form></details>
            )}
            {!loaded ? (
              <p>Loading…</p>
            ) : page === "My bookings" ? (
              <div className="list">
                {!bookings.length && <p>You haven’t booked any tickets yet.</p>}
                {bookings.map((b) => (
                  <article key={b.id}>
                    <small>
                      BOOKING #{b.id} · {b.status.toUpperCase()}
                    </small>
                    <h2>{b.name}</h2>
                    <p>
                      {b.venue} · {showtime(b.starts_at)}
                    </p>
                    <p>
                      {b.tickets} ticket(s) · {money(b.total)}
                    </p>
                    {b.status === "confirmed" && !started(b) && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          change(
                            "/bookings/" + b.id + "/cancel",
                            "POST",
                            null,
                            "Booking cancelled. Tickets restored.",
                          )
                        }
                      >
                        Cancel booking
                      </button>
                    )}
                  </article>
                ))}
              </div>
            ) : page === "Manage" ? (
              <Admin events={events} change={change} busy={busy} />
            ) : (
              <div className="catalog">
                <section className="list">
                  {!events.length && (
                    <p>No upcoming screenings match your search.</p>
                  )}
                  {events.map((e) => (
                    <article key={e.id} className={"card " + (e.id === selected ? "chosen" : "")}>
                      <div className={"poster art-" + (["thriller","comedy"].includes(e.category.toLowerCase()) ? e.category.toLowerCase() : "drama")} aria-hidden="true" />
                      <div className="card-copy">
                        <small>{e.category}</small>
                        <h2>{e.name}</h2>
                        <p>{e.venue}</p>
                        <p>{showtime(e.starts_at)}</p>
                        <footer>
                          <strong>{money(e.ticket_price)}</strong>
                          <button disabled={busy || started(e) || e.seats_available < 1}
                            aria-label={"Book " + e.name}
                            onClick={() => {
                              select(e.id);
                              setQty(1);
                              report("");
                              requestAnimationFrame(() => document.getElementById("ticket-quantity")?.focus());
                            }}>
                            {started(e) ? "Started" : e.seats_available < 1 ? "Sold out" : "Book"}
                          </button>
                        </footer>
                      </div>
                    </article>
                  ))}
                </section>
                {selectedEvent && (
                  <aside>
                    <small>YOUR TICKETS</small>
                    <h2>{selectedEvent.name}</h2>
                    <p>{selectedEvent.venue}</p>
                    <p>{showtime(selectedEvent.starts_at)}</p>
                    <hr />
                    <p>
                      {started(selectedEvent)
                        ? "Screening started"
                        : selectedEvent.seats_available
                          ? selectedEvent.seats_available + " tickets available"
                          : "Sold out"}
                    </p>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        change(
                          "/events/" + selected + "/book",
                          "POST",
                          { tickets: Number(qty) },
                          "Booking confirmed. See My bookings for your tickets.",
                        );
                      }}
                    >
                      <label>
                        Tickets
                        <input
                          type="number"
                          min="1"
                          id="ticket-quantity"
                          max={selectedEvent.seats_available}
                          step="1"
                          required
                          value={qty}
                          onChange={(e) => setQty(e.target.value)}
                        />
                      </label>
                      <div className="flex items-center justify-between">
                        <span>Total</span>
                        <strong>
                          {money(qty * selectedEvent.ticket_price)}
                        </strong>
                      </div>
                      <button
                        className="primary"
                        disabled={
                          busy ||
                          started(selectedEvent) ||
                          selectedEvent.seats_available < 1
                        }
                      >
                        Book tickets
                      </button>
                    </form>
                  </aside>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}

function Admin({ events, change, busy }) {
  const [id, setId] = useState("");
  const item = events.find((e) => e.id === Number(id));
  const edit = Boolean(item);
  const localTime = (s) => {
    const d = new Date(s);
    return new Date(+d - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  };
  function submit(e) {
    e.preventDefault();
    const body = fields(e.currentTarget);
    body.starts_at = new Date(body.starts_at).toISOString();
    if (!edit) body.seats_available = Number(body.seats_available);
    change(
      edit ? "/events/" + id : "/events",
      edit ? "PUT" : "POST",
      body,
      edit ? "Screening updated." : "Screening created.",
    );
  }
  return (
    <section className="admin">
      <label>
        Screening
        <select value={item ? id : ""} onChange={(e) => setId(e.target.value)}>
          <option value="">Create a screening</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {showtime(e.starts_at)}
            </option>
          ))}
        </select>
      </label>
      <form key={item?.id || "new"} onSubmit={submit}>
        {[
          ["event_code", "Event code"],
          ["name", "Movie title"],
          ["venue", "Venue"],
          ["category", "Genre"],
        ].map(([k, l]) => (
          <label key={k}>
            {l}
            <input required name={k} defaultValue={item?.[k]} />
          </label>
        ))}
        <label>
          Showtime (local)
          <input
            type="datetime-local"
            name="starts_at"
            required
            defaultValue={item ? localTime(item.starts_at) : ""}
          />
        </label>
        <label>
          Price ₹
          <input
            type="number"
            name="ticket_price"
            min="0"
            step=".01"
            required
            defaultValue={item?.ticket_price}
          />
        </label>
        {!edit && (
          <label>
            Available seats
            <input type="number" name="seats_available" min="0" required />
          </label>
        )}
        <button className="primary" disabled={busy}>
          {edit ? "Save changes" : "Create screening"}
        </button>
      </form>
      {edit && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              change(
                "/events/" + id + "/add-seats",
                "POST",
                { seats: Number(fields(e.currentTarget).seats) },
                "Seats added.",
              );
            }}
          >
            <label>
              Additional seats
              <input type="number" name="seats" min="1" required />
            </label>
            <button disabled={busy}>Add seats</button>
          </form>
          <button
            disabled={busy}
            onClick={() => {
              if (window.confirm("Delete this screening?"))
                change("/events/" + id, "DELETE", null, "Screening deleted.");
            }}
          >
            Delete screening
          </button>
        </>
      )}
    </section>
  );
}
createRoot(document.getElementById("root")).render(<App />);
