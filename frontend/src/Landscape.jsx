import React, {useState, useEffect} from "react";

const titleKey = title => title.trim().toLowerCase().replace(/\s+/g, " ");
const supplied = new Map([
  ["aadi anant","aadi-anant.jpg"],
  ["ramayan","ramayan.jpg"],
  ["ramayana","ramayan.jpg"],

  ["eetha","eetha.jpg"],
  ["king","king.jpg"]
]);

function original(title) {
  if(titleKey(title)==="interstellar") return "/art/interstellar-banner.png";
  const file = supplied.get(titleKey(title));
  return file ? "/banners/" + file : undefined;
}
// Local overrides are independent of the server's portrait poster store.
function bannerStore(title, file) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("screening-room-banners",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("images");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("images",file?"readwrite":"readonly");
      const store=tx.objectStore("images");
      const request=file?store.put(file,titleKey(title)):store.get(titleKey(title));
      tx.oncomplete=()=>{db.close();resolve(request.result)};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  });
}
export function useBanner(title) {
  const [saved,setSaved]=useState(null);
  useEffect(()=>{
    if(!title)return;
    let active=true, url;
    bannerStore(title).then(file=>{
      if(active && file){
        url=URL.createObjectURL(file);
        setSaved({title,url});
      }
    }).catch(()=>{});
    return ()=>{active=false;if(url) URL.revokeObjectURL(url)};
  },[title]);
  return saved?.title===title?saved.url:original(title);
}

export function selectedBanner(form) {
  const field=form.querySelector(".landscape-picker input");
  return field?.files?.[0];
}
export async function saveBanner(title,file) {
  if(file) await bannerStore(title,file);
}

export function LandscapePicker({title=""}) {
  const current=useBanner(title);
  const [preview,setPreview]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);
  async function pick(event){
    const input=event.currentTarget, file=input.files[0];
    setError("");setPreview("");input.setCustomValidity("");
    if(!file)return;
    input.setCustomValidity("Wait for the landscape preview.");
    try{
      if(!["image/jpeg","image/webp","image/png"].includes(file.type)||file.size>8388608)
        throw Error("Choose a JPG, PNG or WebP up to 8 MB.");
      const image=await createImageBitmap(file);
      const valid=image.width>image.height;
      image.close();
      if(input.files[0]!==file)return;
      if(!valid)throw Error("Choose a landscape image wider than it is tall.");
      input.setCustomValidity("");setPreview(URL.createObjectURL(file));
    }catch(err){
      if(input.files[0]!==file)return;
      input.value="";input.setCustomValidity("");
      setError(err.message || "Cannot open image.");
    }
  }
  return <div className="landscape-picker">
    <label>Landscape banner (optional)
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick}/>
    </label>
    <p>Rotating banner only. JPG, PNG or WebP up to 8 MB. Uploads are saved in this browser for this movie title.</p>
    {(preview||current)&&<img src={preview||current} alt="Landscape preview"/>}
    {error&&<p role="alert">{error}</p>}
    {preview&&<button type="button" onClick={e=>{
      e.currentTarget.parentElement.querySelector("input").value="";setPreview("");
    }}>Undo banner selection</button>}
  </div>;
}
