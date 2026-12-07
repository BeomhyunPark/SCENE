import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// #778: the home-screen / tab icon must not depend on a script that only runs on participant pages.
// vitest runs from the frontend package root.
const frontend = (path: string) => resolve(process.cwd(), path);
const html = readFileSync(frontend("index.html"), "utf8");

function iconLinks() {
  return [...html.matchAll(/<link\b[^>]*>/g)]
    .map(([tag]) => ({
      rel: /\brel="([^"]+)"/.exec(tag)?.[1] ?? "",
      href: /\bhref="([^"]+)"/.exec(tag)?.[1] ?? "",
      sizes: /\bsizes="([^"]+)"/.exec(tag)?.[1],
    }))
    .filter((link) => link.rel.split(/\s+/).some((rel) => rel === "icon" || rel === "apple-touch-icon"));
}

describe("static app icons in index.html (#778)", () => {
  it("declares a favicon and an apple-touch-icon without any script", () => {
    const links = iconLinks();
    expect(links.some((link) => link.rel === "icon")).toBe(true);
    expect(links.find((link) => link.rel === "apple-touch-icon")?.href).toBe("/icons/apple-touch-icon.png");
  });

  it("points every icon link at a file that ships from public/", () => {
    expect(iconLinks().length).toBeGreaterThanOrEqual(2);
    for (const link of iconLinks()) {
      expect(link.href.startsWith("/icons/"), link.href).toBe(true);
      expect(existsSync(frontend(`public${link.href}`)), link.href).toBe(true);
    }
  });

  it("does not declare the manifest statically: it stays participant-only (B6 #549)", () => {
    expect(html).not.toMatch(/rel="manifest"/);
  });
});
