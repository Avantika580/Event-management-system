import {useBanner} from "./Landscape";
import "./landscape.css";
import React, {useEffect, useState} from "react";

// Vertical focal points for the supplied posters. Other movies use the upper third.
const focusByTitle = new Map([
  ["mysaa", "18%"], ["eetha", "14%"], ["king", "3%"], ["ramayan", "33%"],
  ["interstellar", "44%"], ["golmaal 5", "27%"], ["aadi anant", "22%"]
]);

export default function Spotlight({items, MovieArt, choose, busy}) {
  const [index, setIndex] = useState(0);
  const [paused, pause] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hover, setHover] = useState(false);
  const [focused, focus] = useState(false);
  const total = items.length;
  const active = index % total;
  const [id, shows] = items[active];
  const movie = shows[0];
  const banner = useBanner(movie.name);
  const marquee = id==="golmaal 5" && !banner;
  const move = delta => setIndex(i => (i + total + delta) % total);

  useEffect(() => {
    if (total < 2 || paused || hover || focused || busy) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex(i => (i + 1) % total);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [total, paused, hover, focused, busy]);

  return <>
    <div key={id} className="wall" aria-hidden="true"><MovieArt title={movie.name}/></div>
    <section className="hero spotlight" aria-label="Featured movies"
    aria-roledescription="carousel"
    onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
    onFocus={e=>focus(e.target.matches(":focus-visible"))}
    onBlur={()=>focus(false)}
    onKeyDown={e=>{
      if(e.key==="ArrowRight") move(1);
      if(e.key==="ArrowLeft") move(-1);
    }}>
    {marquee ? <div className="marquee" aria-hidden="true"><b>GOLMAAL <i>5</i></b></div> :
    <div className={banner ? "still landscape" : "still"} key={id} aria-hidden="true"
      style={{"--focus-y":focusByTitle.get(id) || "30%"}}>
      <div className="wide"><MovieArt title={movie.name} preview={banner}/></div>
      <img className="original-photo" alt="" fetchPriority="high"
        key={banner || movie.name} src={banner || "/api/poster?title="+encodeURIComponent(movie.name)}
        onError={e=>{e.currentTarget.style.display="none"}}/>
    </div>}
    <div className="billing">
      <small>{choose ? "Now showing" : "Coming soon"} · {movie.category}</small>
      <h2 key={id}>{movie.name}</h2>
      {choose ? <button className="primary" disabled={busy} onClick={()=>choose(id)}
        aria-label={"Book "+movie.name}>Book Now <span aria-hidden="true">→</span></button>
        : <span className="soon-label">Bookings open soon</span>}
    </div>
    {total>1 && <div className="reel">
      <button aria-label="Previous movie" onClick={()=>move(-1)}>‹</button>
      <span>{String(active+1).padStart(2,"0")} / {String(total).padStart(2,"0")}</span>
      <button aria-label="Next movie" onClick={()=>move(1)}>›</button>
      <button aria-label={paused?"Resume rotation":"Pause rotation"} onClick={()=>pause(!paused)}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d={paused?"M3 1 L15 8 L3 15Z":"M3 2h3v12H3zM10 2h3v12h-3z"}/></svg></button>
    </div>}
  </section></>;
}
