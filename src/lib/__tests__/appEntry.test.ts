import { describe, it, expect } from "vitest";
import { entryOf, savedPaths } from "../appEntry";

describe("the running version", () => {
  it("reads the main script from the page, ignoring inline and outside scripts", () => {
    const html = `<script type="application/ld+json">{}</script><script src="https://js.stripe.com/v3.js"></script>
      <script type="module" crossorigin src="/assets/index-CwWj1854.js"></script><link rel="modulepreload" href="/assets/react-Df.js">`;
    expect(entryOf(html)).toBe("/assets/index-CwWj1854.js");
    expect(entryOf("<h1>Mantenimiento</h1>")).toBeNull();
  });
  it("opens the app for its own links and each page for the rest", () => {
    expect(savedPaths("/")).toEqual(["/index.html"]);
    expect(savedPaths("/i/abc")).toEqual(["/index.html"]);
    expect(savedPaths("/blog/")).toEqual(["/blog/index.html"]);
    expect(savedPaths("/blog")).toEqual(["/blog", "/blog/index.html"]);
  });
});
