/* ── App shell: always the latest page, still works offline ───────────
   Opening or reloading Cardigan asks the network for the page first, so
   everyone gets the newest version on every load. The saved copy is only
   for when there is no connection (or a very slow one).

   Installing is instant: nothing is downloaded, so a new worker takes
   over at once. (The previous design downloaded the whole app before
   switching. On a weak signal that took minutes, the old version stayed
   on screen, and "Buscar actualizaciones" waited in line behind it.)
   The offline copy is saved afterwards, in the background, when the page
   sends CACHE_APP. A half-finished copy is never served and resumes on
   the next visit. */

import { SHELL, entryOf, savedPaths } from "./lib/appEntry";

export interface AppFile { url: string; revision?: string | null }

const PREFIX = "cardigan-app-";
const COMPLETE = "/__complete";
const SLOW_MS = 3000;
const PARALLEL = 4;

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function serveApp(sw: ServiceWorkerGlobalScope, manifest: Array<string | AppFile>) {
  const files = manifest.map((f) => (typeof f === "string" ? { url: f, revision: null } : f))
    .map((f) => ({ path: new URL(f.url, sw.location.origin).pathname, revision: f.revision || null }));
  const known = new Set(files.map((f) => f.path));
  const current = PREFIX + hash(JSON.stringify(files));

  async function save(cache: Cache, file: { path: string; revision: string | null }) {
    if (await cache.match(file.path)) return;
    // Hashed names never change content: reuse the copy from an earlier version.
    const have = file.revision ? undefined : await sw.caches.match(file.path, { ignoreVary: true });
    const res = have || await fetch(file.path, { cache: "no-cache", credentials: "same-origin" });
    const isPage = (res.headers.get("content-type") || "").includes("text/html");
    if (!res.ok || isPage !== file.path.endsWith(".html")) throw new Error(`No se pudo guardar ${file.path}`);
    await cache.put(file.path, res);
  }

  async function saveCopy() {
    const cache = await sw.caches.open(current);
    if (await cache.match(COMPLETE)) return;
    const queue = files.filter((f) => f.path !== SHELL);
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) await save(cache, f);
    }));
    // The page goes last, and only if it belongs with these files. After
    // a newer release it wouldn't, and that release's worker saves its own.
    const page = await fetch("/", { cache: "no-store", credentials: "same-origin" });
    const entry = page.ok ? entryOf(await page.clone().text()) : null;
    if (!entry || !known.has(entry)) return;
    await cache.put(SHELL, page);
    await cache.put(COMPLETE, new Response("ok"));

    // Keep one earlier version for tabs still running it.
    const names = await sw.caches.keys();
    const older = names.filter((n) => n.startsWith(PREFIX) && n !== current);
    const drop = [...older.slice(0, -1), ...names.filter((n) => n.startsWith("workbox-precache"))];
    await Promise.all(drop.map((n) => sw.caches.delete(n)));
  }
  let saving: Promise<void> | null = null;
  const saveOnce = () => (saving ||= saveCopy().catch(() => {}).finally(() => { saving = null; }));

  async function savedPage(pathname: string): Promise<Response | undefined> {
    const names = (await sw.caches.keys()).filter((n) => n.startsWith(PREFIX)).reverse();
    for (const name of names) {
      const cache = await sw.caches.open(name);
      if (!(await cache.match(COMPLETE))) continue;
      for (const p of savedPaths(pathname)) {
        const hit = await cache.match(p);
        if (hit) return hit;
      }
    }
    // Copies made by the previous worker, whose keys carry a query string.
    for (const p of savedPaths(pathname)) {
      const hit = await sw.caches.match(p, { ignoreSearch: true });
      if (hit) return hit;
    }
    return undefined;
  }

  async function page(event: FetchEvent, pathname: string): Promise<Response> {
    const network = fetch(event.request);
    const first = await Promise.race([
      network.catch(() => null),
      new Promise<"slow">((ok) => setTimeout(() => ok("slow"), SLOW_MS)),
    ]);
    // A redirect arrives as status 0; the browser follows it.
    if (first instanceof Response && first.status < 500) return first;
    const saved = await savedPage(pathname);
    if (saved) { event.waitUntil(network.catch(() => {})); return saved; }
    return first instanceof Response ? first : network;
  }

  async function file(event: FetchEvent, pathname: string): Promise<Response> {
    const hashed = pathname.startsWith("/assets/");
    const hit = hashed
      ? await sw.caches.match(pathname, { ignoreVary: true })
      : await (await sw.caches.open(current)).match(pathname, { ignoreVary: true });
    return hit || fetch(event.request);
  }

  sw.addEventListener("install", (event) => { event.waitUntil(sw.skipWaiting()); });
  sw.addEventListener("activate", (event) => { event.waitUntil(sw.clients.claim()); });
  sw.addEventListener("message", (event) => {
    if (event.data?.type === "SKIP_WAITING") sw.skipWaiting();
    if (event.data?.type === "CACHE_APP") event.waitUntil(saveOnce());
  });
  sw.addEventListener("fetch", (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== "GET" || url.origin !== sw.location.origin || url.pathname.startsWith("/api/")) return;
    if (request.mode === "navigate") event.respondWith(page(event, url.pathname));
    else if (known.has(url.pathname) && !url.pathname.endsWith(".html") || url.pathname.startsWith("/assets/")) {
      event.respondWith(file(event, url.pathname));
    }
  });
}
