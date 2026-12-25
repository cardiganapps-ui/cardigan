// Everyone gets the newest version when the page loads.
//
// Serves the built app from its own little server so a "release" can be
// swapped in while a browser is using it. A release is a copy of dist/
// with the main script renamed, which is what a real deploy looks like
// to a browser (new file name in the page, changed sw.js).

import { test, expect } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const DIST = path.resolve(process.env.UPDATE_DIST || "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };

// What cardigan.mx shipped until December 2026: the worker saves
// everything before switching and always answers from that copy.
const LEGACY = {
  "/": `<!doctype html><title>old</title><script type="module" crossorigin src="/assets/index-legacy.js"></script><body>old</body>`,
  "/assets/index-legacy.js": `
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!had) { had = true; return; } location.reload(); });
    addEventListener("load", () => navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }));`,
  "/sw.js": `
    addEventListener("install", (e) => e.waitUntil(caches.open("workbox-precache-v2-x").then((c) => c.addAll(["/index.html?__WB_REVISION__=1", "/assets/index-legacy.js"]))));
    addEventListener("activate", (e) => e.waitUntil(clients.claim()));
    addEventListener("fetch", (e) => { const u = new URL(e.request.url); if (e.request.mode === "navigate") e.respondWith(caches.match("/index.html?__WB_REVISION__=1")); else e.respondWith(caches.match(u.pathname).then((r) => r || fetch(e.request))); });`,
};

let server, origin, release, stall, pageLoads, pageDelay;

test.beforeEach(async () => {
  release = "legacy"; stall = false; pageLoads = 0; pageDelay = 0;
  const entry = /assets\/(index-[^"]+)\.js"/.exec(fs.readFileSync(path.join(DIST, "index.html"), "utf8"))[1];
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x").pathname;
    const send = async (body, type) => { if (url === "/") await new Promise((ok) => setTimeout(ok, pageDelay)); res.writeHead(200, { "content-type": type, "cache-control": "public, max-age=0, must-revalidate" }); res.end(body); };
    if (req.headers["sec-fetch-mode"] === "navigate") pageLoads += 1;
    if (release === "legacy") {
      const body = LEGACY[url === "/index.html" ? "/" : url];
      if (body === undefined) { res.writeHead(404); return res.end(); }
      return send(body, url.endsWith(".js") ? TYPES[".js"] : TYPES[".html"]);
    }
    // Weak signal: everything except the page and its scripts hangs.
    if (stall && /\.(png|svg|woff2)$/.test(url)) return undefined;
    const name = url === "/" ? "/index.html" : url;
    const file = path.join(DIST, name.replaceAll(`index-r${release}`, entry));
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()
      || (name.includes(entry) && name.startsWith("/assets/"))) { res.writeHead(404); return res.end(); }
    const type = TYPES[path.extname(file)] || "application/octet-stream";
    if (!/\.(html|js)$/.test(file)) return send(fs.readFileSync(file), type);
    return send(fs.readFileSync(file, "utf8").replaceAll(entry, `index-r${release}`), type);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  origin = `http://127.0.0.1:${server.address().port}`;
});
test.afterEach(() => { server.closeAllConnections(); return new Promise((ok) => server.close(ok)); });

const running = (page) => page.evaluate(() => /assets\/index-([^.]+)\.js/.exec(document.querySelector("script[type=module][src*='/assets/']")?.src || "")?.[1]).catch(() => null);
const expectRelease = (page, want, timeout = 10_000) => expect.poll(() => running(page), { timeout }).toBe(want);
const controlled = (page) => expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller).catch(() => false), { timeout: 10_000 }).toBe(true);
const savedForOffline = (page) => expect.poll(() => page.evaluate(async () => {
  for (const n of await caches.keys()) if (n.startsWith("cardigan-app-") && await (await caches.open(n)).match("/__complete")) return true;
  return false;
}).catch(() => false), { timeout: 25_000 }).toBe(true);

test.setTimeout(60_000);

test("someone stuck on the old version gets the new one, even if downloads stall", async ({ page }) => {
  await page.goto(origin); await controlled(page);
  await page.reload(); await expectRelease(page, "legacy");
  release = "1"; stall = true;
  await page.reload();
  await expectRelease(page, "r1");
  await page.waitForTimeout(1000);
  release = "2"; const before = pageLoads;
  await page.reload({ waitUntil: "domcontentloaded" });
  await expectRelease(page, "r2");
  expect(pageLoads - before).toBe(1); // straight away, no second load
});

test("works offline once saved, then comes back to the newest", async ({ page, context }) => {
  release = "1";
  await page.goto(origin); await controlled(page); await savedForOffline(page);
  await context.setOffline(true); server.closeAllConnections();
  await page.reload(); await expectRelease(page, "r1");
  release = "2";
  await context.setOffline(false);
  await expectRelease(page, "r2");
});

test("a page left open updates itself, but never over unsaved text", async ({ page }) => {
  release = "1";
  await page.goto(origin); await controlled(page);
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const i = document.createElement("textarea"); i.id = "draft"; i.style.cssText = "position:fixed;top:120px;left:0;z-index:99999"; document.body.append(i); });
  await page.locator("#draft").click(); await page.keyboard.type("sin guardar"); await page.locator("#draft").blur();
  release = "2";
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  const button = page.getByRole("button", { name: "Actualizar", exact: true });
  await expect(button).toBeVisible();
  await expect(page.locator("#draft")).toHaveValue("sin guardar");
  expect(await running(page)).toBe("r1");
  await button.click();
  await expectRelease(page, "r2");
  // Nothing typed this time: the next release needs no tap.
  await page.waitForTimeout(1000);
  release = "3"; const before = pageLoads;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectRelease(page, "r3");
  expect(pageLoads - before).toBe(1);
});

test("a very slow connection opens the saved copy and can't loop", async ({ page }) => {
  release = "1";
  await page.goto(origin); await controlled(page); await savedForOffline(page);
  release = "2"; pageDelay = 4500; const before = pageLoads;
  await page.reload();
  expect(await running(page)).toBe("r1"); // something to use while it waits
  await page.waitForTimeout(16_000);
  expect(pageLoads - before).toBeLessThanOrEqual(2); // the reload, and one automatic try
  pageDelay = 0;
  if (await running(page) !== "r2") await page.reload();
  await expectRelease(page, "r2");
});
