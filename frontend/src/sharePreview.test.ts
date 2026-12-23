import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = new DOMParser().parseFromString(readFileSync(resolve(process.cwd(), "index.html"), "utf8"), "text/html");
const og = (name: string) => page.querySelector(`meta[property="og:${name}"]`)?.getAttribute("content");

describe("link preview in index.html", () => {
  it("shows the same title in the tab and in a shared link", () => {
    expect(page.title).toBe("SCENE | 추억이 될 한 장면을 위해");
    expect(og("title")).toBe(page.title);
  });

  it("points at a picture that is really served", () => {
    const url = new URL(og("image") ?? "");
    expect(url.protocol).toBe("https:");
    expect(existsSync(resolve(process.cwd(), "public", url.pathname.slice(1)))).toBe(true);
  });

  it("leaves og:url out, so a shared event link is not turned into the landing page", () => {
    expect(og("url")).toBeUndefined();
  });
});
