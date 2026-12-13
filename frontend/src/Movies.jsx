import Spotlight from "./Spotlight";
import React, { useState } from "react";

const key = s => s.trim().replace(/\s+/g," ").toLowerCase();
const unique = values => [...new Set(values)].sort();
const day = e => new Date(e.starts_at).toLocaleDateString("sv-SE",{timeZone:"Asia/Kolkata"});
import {clock,venueText} from "./screenings.mjs";
const time = e => clock(e.starts_at);
const dateLabel = d => new Date(d+"T12:00+05:30").toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",weekday:"short",day:"numeric",month:"short",year:"numeric"});
const available = e => e.seats_available > 0 && Date.parse(e.starts_at)>Date.now();

export function place(venue="") {
  const parts = venue.split(",").map(s=>s.trim());
  if (parts.length>=3) return {city:parts.pop(),area:parts.pop(),cinema:parts.join(", ")};
  if (key(venue)==="city pride, kothrud") return {city:"Pune",area:"Kothrud",cinema:parts[0]};
  return {cinema:parts[0],area:"",city:parts[1]||""};
}
const cityOf = e => place(e.venue).city || "City unspecified";
export function Movies({view, previews, events,filters,change,busy,report,MovieArt,money}) {
  const list = view === "Upcoming Screenings";
  const [movie,open] = useState("");
  const [city,setCity] = useState("");
  const [date,setDate] = useState("");
  const [id,select] = useState(null);
  const [qty,count] = useState(1);
  function reset(){select(null); count(1); report("");}
  const groups = new Map();
  for(const e of events){
    if(Date.parse(e.starts_at)<=Date.now()) continue;
    const k=key(e.name);
    if(!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(e);
  }
  const showing = [...groups].filter(([, shows]) => shows.some(available));
  if (view === "Coming Soon") {
    const query = new URLSearchParams(filters);
    const title = key(query.get("name") || "");
    const genre = key(query.get("category") || "");
    const results = previews.filter(p => key(p.name).includes(title) &&
      (!genre || key(p.category) === genre));
    return <>
      {!filters && results.length>0 && <Spotlight items={results.map(p=>[key(p.name),[p]])} MovieArt={MovieArt}/>}
      <section className="catalog films">
      <div className="list">
        {!results.length && <p>{filters ? "No releases match these filters." : "No new releases announced yet."}</p>}
        {results.map(p =>
          <article key={p.id} className="card">
            <MovieArt title={p.name}/>
            <div className="card-copy">
              <small>{p.category}</small><h2>{p.name}</h2>
              <p className="preview-note">Bookings open soon</p>
            </div>
          </article>
        )}
      </div>
    </section></>;
  }
  const featured = [...showing].sort(([a],[b])=>Number(b==="interstellar")-Number(a==="interstellar"));
  function choose(k){
    reset();open(k);setCity("");setDate("");window.scrollTo(0,0);
  }
  if(!movie) return <>
    {!list && !filters && featured.length>0 &&
      <Spotlight items={featured} MovieArt={MovieArt} choose={choose} busy={busy}/>}
    <section className="catalog films">
    {list ? <div style={{display:"grid",gap:12}}>
      <small>Showtimes by venue · All times in IST</small>
      {!groups.size && <p>No upcoming screenings match.</p>}
      {events.filter(e=>Date.parse(e.starts_at)>Date.now()).map(e=>
        <article className="screen-row" key={e.id}>
          <MovieArt title={e.name}/>
          <div><small>{e.category}</small><h2>{e.name}</h2><p>{venueText(e.venue)}</p>
            <p>{dateLabel(day(e))} · {time(e)} IST</p></div>
          <div><strong>{money(e.ticket_price)}</strong><p>{e.seats_available} seats left</p>
            <button className="primary" disabled={busy||!available(e)} onClick={()=>{
              reset();open(key(e.name));setCity(cityOf(e));setDate(day(e));select(e.id);window.scrollTo(0,0);
            }}>{available(e)?"Book":"Sold out"}</button></div>
        </article>)}
    </div> :
    <div className="list">
      {!showing.length && <p>{filters?"No movies match these filters.":"No movies available to book. Check Upcoming Screenings for sold-out shows."}</p>}
      {showing.map(([k,shows])=>{
        const first=shows[0];
        return <article className="card" key={k}>
          <MovieArt title={first.name}/>
          <div className="card-copy"><small>{first.category} · From {money(Math.min(...shows.filter(available).map(s=>Number(s.ticket_price))))}</small><h2>{first.name}</h2>
          <footer><button disabled={busy} aria-label={"Book now for "+first.name}
            onClick={()=>choose(k)}>
            Book Now</button></footer></div>
        </article>;
      })}
    </div>}
  </section></>;
  const shows=groups.get(movie)||[];
  const cities=unique(shows.map(cityOf));
  const local=shows.filter(e=>cityOf(e)===city);
  const dates=unique(local.map(day));
  const matching=local.filter(e=>day(e)===date);
  const chosen=matching.find(e=>e.id===id);
  if(chosen){
    const n=Number(qty), max=Number(chosen.seats_available);
    const valid=Number.isInteger(n)&&n>=1&&n<=max&&available(chosen);
    return <aside style={{maxWidth:520,margin:"0 auto",overflowWrap:"anywhere"}}>
      <button disabled={busy} onClick={reset}>← Change showtime</button>
      <h2 style={{marginTop:16}}>{chosen.name}</h2>
      <p>{venueText(chosen.venue)}</p><p>{dateLabel(date)} · {time(chosen)} IST</p><hr/>
      <small>Step 2 of 2 · Tickets</small>
      <form onSubmit={ev=>{
        ev.preventDefault();
        if(valid&&!busy){
          window.scrollTo(0,0);
          change("/events/"+chosen.id+"/book","POST",{tickets:n},
            {name:chosen.name,venue:chosen.venue,starts_at:chosen.starts_at,tickets:n,total:n*chosen.ticket_price});
        }
      }}>
        <label htmlFor="ticket-quantity" style={{fontSize:20}}>Number of seats</label>
        <div style={{display:"grid",gridTemplateColumns:"52px minmax(0,1fr) 52px",gap:10}}>
          <button type="button" aria-label="Remove one seat" disabled={busy||n<=1} onClick={()=>count(Math.max(1,Math.ceil(n)-1))}>−</button>
          <input id="ticket-quantity" type="number" min="1" step="1" max={max} required disabled={busy}
            style={{textAlign:"center",fontSize:22}} value={qty} onChange={ev=>count(ev.target.value)}/>
          <button type="button" aria-label="Add one seat" disabled={busy||n>=max} onClick={()=>count(Math.min(max,Math.floor(n)+1))}>+</button>
        </div>
        <p>{max} seats available · {money(chosen.ticket_price)} each</p>
        {!valid&&<p role="alert">Choose a whole number from 1 to {max}.</p>}
        <div aria-live="polite" className="flex justify-between">Total <strong>{valid?money(n*chosen.ticket_price):"—"}</strong></div>
        <button className="primary" disabled={busy||!valid}>{busy?"Booking…":"Confirm Booking"}</button>
      </form>
    </aside>;
  }
  return <section className="catalog schedule" style={{gridTemplateColumns:"minmax(0,1fr)",maxWidth:780,margin:"auto"}}>
    <div>
      <button onClick={()=>{reset();open("");}}>← Back to results</button>
      <h2>{shows[0]?.name || "No upcoming shows remain"}</h2>
      <p>Step 1 of 2 · Pick a city and date, then click a showtime to choose seats.</p><div className="choices">
        <label>City<select value={city} onChange={ev=>{reset();setCity(ev.target.value);setDate("");}}>
          <option value="">Choose city</option>{cities.map(c=><option key={c}>{c}</option>)}
        </select></label>
        <label>Date (IST)<select disabled={!city} value={date} onChange={ev=>{reset();setDate(ev.target.value);}}>
          <option value="">Choose date</option>{dates.map(d=><option key={d} value={d}>{dateLabel(d)}</option>)}
        </select></label>
      </div>
      {date&&!matching.length&&<p>No remaining shows for this date.</p>}
      {unique(matching.map(e=>e.venue)).map(v=><article key={v}>
        <h3>{venueText(v)}</h3><div className="slots">
        {matching.filter(e=>e.venue===v).map(e=><button key={e.id} aria-pressed={id===e.id}
          disabled={!available(e)||busy} onClick={()=>{reset();select(e.id);
            window.scrollTo(0,0);}}>
          {time(e)} IST · {available(e)?money(e.ticket_price):"Sold out"} {available(e)?" · Choose seats →":""}
        </button>)}</div>
      </article>)}
    </div>
  </section>;
}
