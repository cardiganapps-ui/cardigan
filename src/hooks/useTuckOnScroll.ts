import { useEffect, useState } from "react";

const STEP = 24; // px of travel in one direction before reacting
const TOP = 40;  // always visible this close to the top

/* True while the user is reading down a page, false as soon as they scroll
   back up, reach the top or change screen. Lets the floating "+" step aside
   instead of sitting on amounts and statuses. */
export function useTuckOnScroll(): boolean {
  const [tucked, setTucked] = useState(false);

  useEffect(() => {
    let page: Element | null = null;
    let turn = 0;  // where the current direction started
    let last = 0;
    // Scroll doesn't bubble; capture hears whichever page is mounted.
    const onScroll = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLElement) || !el.classList.contains("page")) return;
      const y = el.scrollTop;
      if (el !== page) { page = el; turn = last = y; }
      const goingDown = y > last;
      if (goingDown !== last > turn) turn = last;
      last = y;
      // The iOS bounce at the very end reads as "up"; ignore it.
      const atEnd = y + el.clientHeight >= el.scrollHeight - 2;
      if (y < TOP) setTucked(false);
      else if (y - turn > STEP) setTucked(true);
      else if (turn - y > STEP && !atEnd) setTucked(false);
    };
    const reset = () => { page = null; setTucked(false); };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("hashchange", reset);
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("hashchange", reset);
    };
  }, []);

  return tucked;
}
