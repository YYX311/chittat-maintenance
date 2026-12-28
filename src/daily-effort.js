import { useEffect, useState } from "react";
import { sessionFetch } from "./session-fetch";

const dayHK = () => new Date(Date.now()+8*3600_000).toISOString().slice(0,10);
const endpoint = "/api/v1/daily-effort";
const skippedKey = id => "ct-effort-signout-v1:"+id;

// Load before the dialog opens so buttons do not jump when a request completes.
export function useDailyEffort(workerId) {
  const [day, setDay] = useState(dayHK);
  const [invitation, setInvitation] = useState(null);
  useEffect(()=>{
    setInvitation(null);
    if (!workerId) return;
    const nextDay = Date.parse(day+"T00:00:00+08:00")+86400000;
    const timer = setTimeout(()=>setDay(dayHK()), Math.max(1,nextDay-Date.now()+20));
    const onFocus = ()=>setDay(dayHK());
    window.addEventListener("focus",onFocus);
    let stopped = false;
    async function check() {
      try { if (localStorage.getItem(skippedKey(workerId))===day) return; } catch {}
      try {
        const res = await sessionFetch(endpoint,{signal:AbortSignal.timeout(6000)});
        if (!res.ok || stopped) return;
        const state = await res.json();
        if (!stopped && state.day===day && state.answered===false) setInvitation({day,workerId});
      } catch { /* Sign-out never depends on this request. */ }
    }
    void check();
    return ()=>{ stopped=true; clearTimeout(timer); window.removeEventListener("focus",onFocus); };
  },[workerId,day]);
  try { if (invitation && localStorage.getItem(skippedKey(workerId))===day) return null; } catch {}
  return invitation && workerId===invitation.workerId && day===invitation.day ? invitation : null;
}

// Called only after the unsynced-changes check. No local rating or offline retry queue.
export async function finishDailyEffort(invitation, effort) {
  if (!invitation || invitation.day!==dayHK()) return;
  const {workerId,day}=invitation;
  try { localStorage.setItem(skippedKey(workerId),day); } catch {}
  if (effort==null) return;
  try {
    const res = await sessionFetch(endpoint,{
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({day,effort}),signal:AbortSignal.timeout(2000)
    });
    return res.ok;
  } catch { return false; }
}
