/* ── Staying on the latest version ────────────────────────────────────
   Loading the page already brings the newest version (see swShell.ts).
   This covers a page that stays open: it compares the main script it is
   running with the one on the live site, and reloads when that can't
   interrupt anything. Otherwise UpdatePrompt shows "Actualizar". */

import { entryOf } from "./appEntry";
import { isNative } from "./platform";

export const UPDATE_EVENT = "cardigan-update-ready";
const TRIED_KEY = "cardigan.update.tried";
const EVERY_MS = 15 * 60_000;
const AWAY_MS = 10_000;
const CHECK_TIMEOUT_MS = 8000;

let pending: string | null = null;
let touched = false;   // any tap or key since the page loaded or came back
let writing = 0;       // saves on their way to a server
const edited = new Set<Element>();

export const pendingUpdate = () => pending;

function runningEntry(): string | null {
  const src = document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute("src");
  return src ? new URL(src, window.location.origin).pathname : null;
}

/** The live version's main script if it isn't the one running, else null.
 *  Throws when the site can't be reached. */
export async function findUpdate(): Promise<string | null> {
  const running = runningEntry();
  if (!running) return null; // dev server
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch("/", { cache: "no-store", signal: stop.signal });
    const live = res.ok ? entryOf(await res.text()) : null;
    if (!live) throw new Error("No live version");
    const path = new URL(live, window.location.origin).pathname;
    return path === running ? null : path;
  } finally { clearTimeout(timer); }
}

/** False while a reload could lose something: an open sheet, a field the
 *  person typed in, a note on screen, or a save still in progress. */
export function safeToReload(): boolean {
  if (writing > 0) return false;
  if (document.querySelector(".sheet-overlay, .confirm-dialog-overlay, .drawer-overlay")) return false;
  const active = document.activeElement;
  if (active instanceof HTMLElement && active.matches("input, textarea, select, [contenteditable='true']")) return false;
  for (const el of edited) { if (el.isConnected) return false; edited.delete(el); }
  return ![...document.querySelectorAll("[contenteditable='true']")].some((el) => (el.textContent || "").trim());
}

/** One automatic reload per version, so a bad connection can't loop. */
export function mayAutoReload(version: string): boolean {
  try { return sessionStorage.getItem(TRIED_KEY) !== version; } catch { return false; }
}

export function applyUpdate(version: string) {
  try { sessionStorage.setItem(TRIED_KEY, version); } catch { /* private mode */ }
  window.location.reload();
}

async function check() {
  if (document.visibilityState !== "visible") return;
  let version: string | null;
  try { version = await findUpdate(); } catch { return; }
  if (!version) return;
  pending = version;
  if (!touched && safeToReload() && mayAutoReload(version)) applyUpdate(version);
  else window.dispatchEvent(new Event(UPDATE_EVENT));
}

function watchActivity() {
  const touch = () => { touched = true; };
  window.addEventListener("pointerdown", touch, { passive: true, capture: true });
  window.addEventListener("keydown", touch, { passive: true, capture: true });
  window.addEventListener("input", (e) => {
    touched = true;
    if (e.target instanceof Element) edited.add(e.target);
  }, { passive: true, capture: true });

  const send = window.fetch;
  window.fetch = function countWrites(input: RequestInfo | URL, init?: RequestInit) {
    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    const sent = send.call(window, input, init);
    if (method === "GET" || method === "HEAD") return sent;
    writing += 1;
    const done = () => { writing -= 1; };
    sent.then(done, done);
    return sent;
  };
  // Document uploads use XHR for their progress bar.
  const upload = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function countUploads(body) {
    writing += 1;
    this.addEventListener("loadend", () => { writing -= 1; }, { once: true });
    upload.call(this, body);
  };
}

export function startUpdates() {
  // The store apps carry their own copy and update through the stores.
  if (isNative()) return;
  watchActivity();

  let leftAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { leftAt = Date.now(); return; }
    // Back after a while: whatever they were tapping is over.
    if (Date.now() - leftAt > AWAY_MS) touched = false;
    void check();
  });
  window.addEventListener("online", () => { void check(); });
  window.addEventListener("pageshow", (e) => { if (e.persisted) void check(); });
  window.addEventListener("load", () => { void check(); });
  setInterval(() => { void check(); }, EVERY_MS);

  if (!("serviceWorker" in navigator)) return;
  const saveOffline = () => { setTimeout(() => navigator.serviceWorker.controller?.postMessage({ type: "CACHE_APP" }), 2500); };
  navigator.serviceWorker.addEventListener("controllerchange", () => { saveOffline(); void check(); });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    saveOffline();
  });
}
