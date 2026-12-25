/* Shared by the page (appUpdate.ts) and the service worker (swShell.ts),
   so it can't use anything that exists in only one of them. */

export const SHELL = "/index.html";

/** The app's main script, which has a different name in every version. */
export function entryOf(html: string): string | null {
  return /<script\b[^>]*\bsrc="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1] || null;
}

/** Where a page may be saved: "/blog/" and "/blog" → "/blog/index.html".
 *  Invite and referral links are the app itself. */
export function savedPaths(pathname: string): string[] {
  if (pathname === "/" || /^\/[ic]\//.test(pathname)) return [SHELL];
  if (pathname.endsWith("/")) return [`${pathname}index.html`];
  return [pathname, `${pathname}/index.html`];
}
