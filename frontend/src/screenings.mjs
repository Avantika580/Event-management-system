// India uses UTC+05:30 year-round. Never interpret an IST input as browser time.
export const istInput = value => new Date(Date.parse(value)+330*60000).toISOString().slice(0,16);
export function utcStart(date,time) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:[0-5]\d$/.test(time)
      || time<"08:00" || time>"19:00") return null;
  const input=date+"T"+time;
  const ms=Date.parse(input+"+05:30");
  if(!Number.isFinite(ms) || istInput(new Date(ms).toISOString())!==input) return null;
  return new Date(ms).toISOString();
}
export function clock(value) {
  const [hour,minute]=istInput(value).slice(11).split(":");
  return (Number(hour)%12||12)+":"+minute+(hour>=12?" PM":" AM");
}
export function venueText(value="") {
  const parts=value.split(",").map(s=>s.trim()).filter(Boolean);
  if(parts.length>=3){
    const city=parts.at(-1),area=parts.at(-2);
    if(area.toLowerCase().endsWith(" "+city.toLowerCase()))
      parts[parts.length-2]=area.slice(0,-city.length).trim();
    else if(area.toLowerCase()===city.toLowerCase()) parts.splice(-2,1);
  }
  return parts.join(", ");
}
