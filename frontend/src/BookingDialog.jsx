import React,{useEffect,useRef} from "react";
import {venueText} from "./screenings.mjs";

export default function BookingDialog({data,close,confirm,history,MovieArt,money,showtime}) {
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const b=data.booking, cancel=data.cancel;
  return <dialog ref={ref} className="stub" aria-labelledby="stub-title" onCancel={close}>
    <div className="stub-head">
      {!cancel&&<span aria-hidden="true">✓</span>}
      <small>{b.id!=null?"Booking #"+b.id:"Screening Room"}</small>
      <h2 id="stub-title">{cancel?"Cancel this booking?":"Booking confirmed"}</h2>
    </div>
    <div className="stub-body">
      <MovieArt title={b.name}/>
      <div><h3>{b.name}</h3><p>{venueText(b.venue)}</p>
      <p>{showtime(b.starts_at)} IST</p>
      <strong>{b.tickets} {Number(b.tickets)===1?"ticket":"tickets"} · {money(b.total)}</strong></div>
    </div>
    <footer>
      {cancel&&<p>The seats will be released immediately. This cannot be undone.</p>}
      <button className={cancel?"primary":""} onClick={close}>{cancel?"Keep booking":"Close"}</button>
      <button className={cancel?"danger":"primary"} onClick={cancel?confirm:history}>{cancel?"Confirm cancellation":"View My Bookings"}</button>
    </footer>
  </dialog>;
}
