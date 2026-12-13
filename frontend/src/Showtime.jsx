import React,{useState} from "react";
import {istInput,utcStart,clock} from "./screenings.mjs";

export default function Showtime({start}) {
  const [date,time]=start?istInput(start).split("T"):["",""];
  const legal=!!utcStart(date,time);
  const [hour,setHour]=useState(legal?time.slice(0,2):"");
  const [minute,setMinute]=useState(legal?time.slice(3):"00");
  return <fieldset className="when">
    <legend>Screening start · IST</legend>
    {start&&!legal&&<p role="alert">Current start is {clock(start)} IST. Choose a new time before saving.</p>}
    <label>Date<input type="date" name="show_date" required min={istInput(new Date().toISOString()).slice(0,10)} defaultValue={date}/></label>
    <div className="time-pair">
      <label>Hour<select required value={hour} onChange={e=>{
        setHour(e.target.value);
        if(e.target.value==="19")setMinute("00");
      }}>
        <option value="">Select hour</option>
        {Array.from({length:12},(_,i)=>i+8).map(h=>
          <option key={h} value={String(h).padStart(2,"0")}>{h%12||12} {h<12?"AM":"PM"}</option>)}
      </select></label>
      <label>Minutes<select required value={minute} onChange={e=>setMinute(e.target.value)}>
        {Array.from({length:hour==="19"?1:60},(_,i)=>String(i).padStart(2,"0")).map(m=><option key={m}>{m}</option>)}
      </select></label>
    </div>
    <input type="hidden" name="show_time" value={hour?hour+":"+minute:""}/>
    <p>{hour&&<strong>{Number(hour)%12||12}:{minute} {hour<12?"AM":"PM"} IST · </strong>}8:00 AM to 7:00 PM IST</p>
  </fieldset>;
}
