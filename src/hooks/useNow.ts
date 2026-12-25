import { useEffect, useState } from "react";

/* The current time, fresh to the minute. Also refreshed when the app comes
   back to the front: phones freeze timers in the background, and "en 20 min"
   must not be an hour old. */
export function useNow(everyMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    const id = setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [everyMs]);
  return now;
}
