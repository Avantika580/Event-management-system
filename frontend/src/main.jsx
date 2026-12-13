import { LandscapePicker, selectedBanner, saveBanner } from "./Landscape";
import {Movies,place} from "./Movies";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import "./cinema.css";
import "./spotlight.css";
import "./polish.css";
import BookingDialog from "./BookingDialog";
import Showtime from "./Showtime";
import {utcStart,istInput,clock,venueText} from "./screenings.mjs";

const money = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);
const showtime = value => new Date(value).toLocaleDateString("en-IN", {
  timeZone:"Asia/Kolkata",dateStyle:"medium"
})+" · "+clock(value);
const started = (e) => Date.parse(e.starts_at) <= Date.now();
const fields = (form) => Object.fromEntries(new FormData(form));
const searchFields = [
  ["name", "Movie", "search"],
  ["venue", "Cinema, area or city", "text"],
  ["category", "Genre", "text"],
  ["date_from", "From (IST)", "date"],
  ["date_to", "Through (IST)", "date"],
  ["min_price", "Min ₹", "number"],
  ["max_price", "Max ₹", "number"],
];

function MovieArt({title, preview}) {
  const [missing, setMissing] = useState("");
  const hue = Array.from(title).reduce((n,ch) => (n*31+ch.codePointAt(0))%360, 0);
  const orbit = /interstellar/i.test(title);
  return <div className={"film-art " + (orbit ? "orbit" : "")} aria-hidden="true"
    style={{"--tone":hue}}>
    <span>{title}</span>
    {(preview || missing !== title) && <img loading="lazy" alt=""
      src={preview || "/api/poster?title="+encodeURIComponent(title)}
      onLoad={(e) => {e.currentTarget.style.opacity = "1";}} onError={() => setMissing(title)} />}
  </div>;
}

function PosterPicker({item, required = false}) {
  const [preview, setPreview] = useState("");
  const [problem, setProblem] = useState("");
  const [working, setWorking] = useState(false);
  async function pick(ev) {
    const file = ev.target.files[0];
    if (!file) return;
    ev.target.value = "";
    setWorking(true);
    setProblem("");
    let image;
    try {
      if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>8388608)
        throw Error("Choose a JPG, PNG or WebP up to 8 MB.");
      image = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1,720/image.width,1080/image.height);
      canvas.width = Math.max(1,Math.round(image.width*scale));
      canvas.height = Math.max(1,Math.round(image.height*scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const data = canvas.toDataURL("image/jpeg",0.86);
      if (data.length>1200000) throw Error("Choose a smaller image.");
      setPreview(data);
    } catch(err) {
      setProblem(err.message || "Unable to read the poster.");
    } finally {
      image?.close();
      setWorking(false);
    }
  }
  return <div className="poster-picker">
    <MovieArt title={item?.name || "Preview"} preview={preview}/>
    <div><label>Movie poster{required ? "" : " (optional)"}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={working} onChange={pick}/>
    </label>
    <p>{working ? "Preparing poster…" : "JPG, PNG or WebP up to 8 MB. Shared by all screenings with this title."}</p>
    {preview && <button type="button" onClick={()=>setPreview("")}>Undo selection</button>}
    {problem && <p role="alert">{problem}</p>}
    {working && <input type="hidden" name="preparing" value="yes"/>}
    {preview && <input type="hidden" name="poster_jpeg" value={preview.split(",")[1]}/>}
    </div></div>;
}

function App() {
  const [dialog,setDialog]=useState(null);
  const [visible,reveal]=useState(false);
  const [user, setUser] = useState(() =>
    JSON.parse(sessionStorage.getItem("session") || "null"),
  );
  const [previewMode, setPreviewMode] = useState(false);
  const [view, setView] = useState("Now Showing");
  const [previews, setPreviews] = useState([]);
  const [register, setRegister] = useState(false),
    [page, setPage] = useState("Screenings");
  const [events, setEvents] = useState([]),
    [bookings, setBookings] = useState([]);
  const [filters, setFilters] = useState(""),
    [revision, refresh] = useState(0);
  const [message, report] = useState(""),
    [busy, lock] = useState(false),
    [loaded, ready] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  function logout() {
    setDialog(null); reveal(false);
    setRegister(false);
    ready(false);
    sessionStorage.removeItem("session");
    setUser(null);
    setView("Now Showing");
    setPreviews([]);
    setPage("Screenings");
    setBookings([]);
    setEvents([]);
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
      const data = await response.json().catch(() => ({}));
      if (response.status === 401 && user) logout();
      throw Error(
        Array.isArray(data.detail)
          ? data.detail.map((d) => d.loc.at(-1) + " " + d.msg).join(", ")
          : data.detail || "Request failed (" + response.status + "). Check that FastAPI is running on the configured proxy port.",
      );
    }
    return response.status === 204 ? null : response.json();
  }
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (!user) return;
    setLoadError("");
    let active = true;
    ready(false);
    const history = page === "My bookings";
    const query = new URLSearchParams(filters);
    const venue = query.get("venue")?.trim().toLowerCase();
    query.delete("venue");
    const previewPage = page === "Screenings" && view === "Coming Soon";
    const path = page === "Screenings" && query.size ? "/events/search?" + query : "/events";
    Promise.all([
      previewPage ? [] : api(history ? "/bookings/me" : path),
      previewPage || page === "Manage" ? api("/coming-soon") : [],
    ]).then(([data, releases]) => {
        if (active) setPreviews(releases);
        if (!active) return;
        if (history) setBookings(data);
        else {
          setEvents(page==="Screenings" && venue ? data.filter(e=>
            [e.venue,place(e.venue).city].join(" ").toLowerCase().includes(venue)
          ) : data);
        }
        ready(true);
      })
      .catch((e) => {
        if (active) setLoadError(e.message);
      });
    return () => {
      active = false;
    };
  }, [user, page, filters, revision, view]);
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
    setPreviewMode(false);
    if (p !== page) ready(false);
    if (p !== page) setFilters("");
    setPage(p);
    report("");
  }
  async function auth(e) {
    e.preventDefault();
    const body = fields(e.currentTarget);
    await run(async () => {
      if (register) await api("/auth/register", "POST", body);
      body.email=body.email.trim();
      const account = await api("/auth/login", "POST", body);
      account.email=account.email || body.email;
      reveal(false);
      sessionStorage.setItem("session", JSON.stringify(account));
      setUser(account);
    });
  }
  async function change(path, method, body, success, banner) {
    await run(async () => {
      const result = await api(path, method, body);
      let warning="";
      if(banner){
        try { await saveBanner(body.name,banner); }
        catch { warning=" Listing saved, but the browser could not save the landscape banner."; }
      }
      if(path.endsWith("/book")){
        setDialog({booking:{...success,id:result?.id??result?.booking_id,
          total:result?.total??success.total,tickets:result?.tickets??success.tickets}});
      } else if (path === "/events" && method === "POST") {
        setFilters("");
        setView("Upcoming Screenings");
        setPage("Screenings");
        report(result.name + " created for " + showtime(result.starts_at) + " IST at " + venueText(result.venue) + "." + warning);
      } else {
        report(success + warning);
      }
      refresh((n) => n + 1);
    });
  }
  const query = new URLSearchParams(filters);
  const toolbar = <form className="browse" key={view+filters} role="search" onSubmit={e=>{
    e.preventDefault();
    const form=e.currentTarget;
    const values=Object.entries(fields(form)).filter(([,v])=>v.trim());
    setFilters(new URLSearchParams(values).toString());
    form.querySelector("details").open=false;
    report("");
  }}>
              <div className="movie-tabs" role="group" aria-label="Browse movies">
                {["Now Showing", "Coming Soon", "Upcoming Screenings"].map(label =>
                  <button type="button" key={label} aria-pressed={view === label} disabled={busy}
                    onClick={() => {
                      if (view === label) return;
                      setView(label);
                      setFilters("");
                      report("");
                      ready(false);
                    }}>{label}</button>
                )}
              </div>

    <div className="search-box">
      <button aria-label="Search movies"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10" cy="10" r="8"/><path d="m16 16 6 6"/></svg></button>
      <input aria-label="Movie title" name="name" type="search" placeholder="Search movies" defaultValue={query.get("name") || ""}/>
    </div>
    <details className="refine">
      <summary><svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" fill="white"><path d="M0 4h20M0 10h20M0 16h20"/><circle cx="14" cy="4" r="2"/><circle cx="5" cy="10" r="2"/><circle cx="12" cy="16" r="2"/></svg>Filters</summary>
      <div className="filters">
        {searchFields.slice(1).filter(([k])=>view!=="Coming Soon" || k==="category").map(([name,label,type])=>
          <label key={name}>{label}<input name={name} type={type} defaultValue={query.get(name)||""} step={type==="number"?".01":undefined}/></label>)}
        <button className="primary">Apply filters</button>
        <button type="button" onClick={e=>{e.currentTarget.closest("details").open=false;refresh(n=>n+1)}}>Refresh</button>
      </div>
    </details>
    {filters && <button type="button" onClick={()=>setFilters("")}>Clear filters</button>}
  </form>;
  return (
    <>
      <header>
        <div className="brand">
          <span aria-hidden="true" />Screening Room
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
                disabled={busy} onClick={() => changePage(p)}
              >
                {p === "Screenings" ? "Movies" : p === "My bookings" ? "My Bookings" : p}
              </button>
            ))}
            <details className="account"
              onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false;}}
              onKeyDown={e=>{if(e.key==="Escape") e.currentTarget.open=false;}}>
              <summary aria-label="Account">{(user.email || user.role || "U").slice(0,1).toUpperCase()}</summary>
              <button disabled={busy} onClick={logout}>Sign out</button>
            </details>
          </nav>
        )}
      </header>
      <main className={user && page==="Screenings"?"cinema":user && page==="My bookings"?"booking-history":""}>
        {user&&dialog&&<BookingDialog data={dialog} MovieArt={MovieArt} money={money} showtime={showtime}
          close={()=>setDialog(null)} history={()=>{setDialog(null);changePage("My bookings")}}
          confirm={()=>{
            const b=dialog.booking;
            setDialog(null);
            if(started(b))return report("This screening has already started.");
            change("/bookings/"+b.id+"/cancel","POST",null,"Booking cancelled. Tickets restored.");
          }}/>}
        {user && message && page !== "Manage" && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {!user ? (
          <section className="auth">
            <p className="eyebrow">Screening Room</p>
            <h1>{register ? "Create account" : "Sign in"}</h1>
            <form onSubmit={auth} onInput={()=>report("")}
              onInvalid={e=>report(e.target.name==="email"?"Enter a valid email address.":"Enter your password.")}>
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
                  type={visible?"text":"password"}
                  name="password"
                  autoComplete={register ? "new-password" : "current-password"}
                  required
                />
              </label>
              <button type="button" className="reveal" aria-pressed={visible} onClick={()=>reveal(!visible)}>
                {visible?"Hide password":"Show password"}
              </button>
              {message && <p role="alert" className="auth-error">{message}</p>}
              <button className="primary" disabled={busy}>
                {register ? "Register and sign in" : "Sign in"}
              </button>
            </form>
            <button
              className="link"
              onClick={() => {
                setRegister(!register); reveal(false);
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
                ? "Movies"
                : page === "Manage"
                  ? "Manage screenings"
                  : page}
            </h1>
            {page === "Screenings" && toolbar}
            {loadError ? (
              <div role="alert">{loadError} <button onClick={() => refresh(n => n + 1)}>Retry</button></div>
            ) : !loaded ? (
              <p>Loading…</p>
            ) : page === "My bookings" ? (
              <div className="list">
                {!bookings.length && <p>You haven’t booked any tickets yet.</p>}
                {bookings.map((b) => (
                  <article key={b.id} className="ticket" data-status={b.status}>
                    <MovieArt title={b.name}/>
                    <div className="ticket-details">
                      <div className="ticket-id">Booking #{b.id}
                        <span data-status={b.status}>{b.status}</span>
                      </div>
                      <h2>{b.name}</h2>
                      <p>{venueText(b.venue)}</p>
                      <p>{showtime(b.starts_at)} IST</p>
                    </div>
                    <div className="ticket-total">
                      <p>{b.tickets} {Number(b.tickets)===1?"ticket":"tickets"}</p>
                      <strong>{money(b.total)}</strong>
                    {b.status === "confirmed" && !started(b) && (
                      <button
                        disabled={busy}
                        onClick={()=>setDialog({cancel:true,booking:b})}
                      >
                        Cancel booking
                      </button>
                    )}
                    </div>
                  </article>
                ))}
              </div>
            ) : page === "Manage" ? (
              <Admin previewMode={previewMode} setPreviewMode={setPreviewMode} previews={previews} message={message} report={report} events={events} change={change} busy={busy} />
            ) : (
              <Movies view={view} previews={previews} events={events} filters={filters} change={change} busy={busy} report={report} MovieArt={MovieArt} money={money}/>
            )}
          </>
        )}
      </main>
    </>
  );
}

function Admin({ previewMode, setPreviewMode, previews, message, report, events, change, busy }) {

  function publish(e) {
    e.preventDefault();
    const movie = fields(e.currentTarget);
    if (movie.preparing) return report("Wait for the poster preview.");
    if (!movie.poster_jpeg) return report("Choose a movie poster.");
    change("/coming-soon", "POST", movie, movie.name + " added to Coming Soon.",selectedBanner(e.currentTarget));
  }
  const [id, setId] = useState("");
  const item = events.find((e) => e.id === Number(id));
  const edit = Boolean(item);
  const [copy,setCopy]=useState("");
  const releases = previews.map(p => ({...p, id: "preview-" + p.id}));
  const movie = [...events, ...releases].find(e => String(e.id) === copy);
  const location=place(venueText(item?.venue));
  const options=[...new Map(events.map(e=>[e.name.trim().toLowerCase(),e])).values()];
  function submit(e) {
    e.preventDefault();
    const body = fields(e.currentTarget);
    const venue=[body.cinema,body.area,body.city].map(v=>v.trim());
    if(venue.some(v=>!v||v.includes(","))) {report("Enter cinema, area and city separately, without commas.");return;}
    body.venue=venueText(venue.join(", "));
    delete body.city; delete body.area; delete body.cinema;
    if (body.preparing) {report("Wait for the poster preview, then save."); return;}
    body.starts_at=utcStart(body.show_date,body.show_time);
    delete body.show_date;
    delete body.show_time;
    if(!body.starts_at) return report("Select a start between 8:00 AM and 7:00 PM IST.");
    if(Date.parse(body.starts_at)<=Date.now())return report("Choose a future date and time in IST.");
    if (!edit) body.seats_available = Number(body.seats_available);
    change(
      edit ? "/events/" + id : "/events",
      edit ? "PUT" : "POST",
      body,
      edit ? "Screening updated." : "Screening created.",
      selectedBanner(e.currentTarget),
    );
  }
  return (
    <section className="admin">
      <div className="movie-tabs">
        {["Screenings", "Coming Soon"].map((label, i) =>
          <button key={label} disabled={busy} aria-pressed={previewMode === Boolean(i)}
            onClick={() => {setPreviewMode(Boolean(i)); report("");}}>{label}</button>)}
      </div>
      {previewMode ? <>
        <form onSubmit={publish}>
          <label>Movie title<input required name="name"/></label>
          <label>Genre<input required name="category"/></label>
          <PosterPicker required/>
          <LandscapePicker/>
          <button className="primary" disabled={busy}>Publish to Coming Soon</button>
        </form>
        {message && <p role="status" className="notice">{message}</p>}
        {releases.map(movie =>
          <div className="preview-row" key={movie.id}>
            <MovieArt title={movie.name}/>
            <div><strong>{movie.name}</strong><p>{movie.category}</p>
              <button disabled={busy} onClick={() => {
                setId(""); setCopy(movie.id); setPreviewMode(false); report("");
              }}>Schedule show</button>
              <button className="link" disabled={busy} onClick={() => {
                if (window.confirm("Remove " + movie.name + " from Coming Soon?"))
                  change("/coming-soon/" + movie.id.slice(8), "DELETE", null, "Preview removed.");
              }}>Remove</button>
            </div>
          </div>
        )}
      </> : <>
      <label>
        Screening
        <select value={item ? id : ""} onChange={(e) => {report(""); setCopy("");setId(e.target.value);}}>
          <option value="">Create a screening</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {venueText(e.venue)} · {showtime(e.starts_at)} IST{utcStart(...istInput(e.starts_at).split("T"))?"":" · Review time"}
            </option>
          ))}
        </select>
      </label>
      {!edit && <label style={{marginTop:16}}>Movie
        <select value={copy} onChange={e=>setCopy(e.target.value)}>
          <option value="">New movie</option>
          {releases.map(e=><option key={e.id} value={e.id}>{e.name} · Coming Soon</option>)}
          {options.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}
        </select></label>}
      <form key={item?.id || "new"+copy} onSubmit={submit}>
        <PosterPicker item={item||movie}/>
        <LandscapePicker title={(item||movie)?.name}/>
        {["cinema","area","city"].map(k=><label key={k}>{k==="cinema"?"Cinema name":k==="area"?"Area":"City"}
          <input name={k} required defaultValue={location[k]} list={k}/>
          <datalist id={k}>{[...new Set(events.map(e=>place(e.venue)[k]))].map(v=><option key={v} value={v}/>)}</datalist>
        </label>)}
        {[
          ["event_code", "Event code"],
          ["name", "Movie title"],

          ["category", "Genre"],
        ].map(([k, l]) => (
          <label key={k}>
            {l}
            <input required name={k} readOnly={!!movie && k!=="event_code"} defaultValue={item?.[k] ?? (k==="event_code"?"":movie?.[k])} />
          </label>
        ))}
        <Showtime start={item?.starts_at}/>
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
          {busy ? "Saving…" : edit ? "Save changes" : "Create screening"}
        </button>
      </form>
      {message && <p role="status" className="notice">{message}</p>}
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
      </>}
    </section>
  );
}
createRoot(document.getElementById("root")).render(<App />);
