import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// #1170: screens are separate hashed chunks. They may be cached for good, while index.html (which
// names the current chunks) must be checked on every visit, and a chunk a deploy removed must be a
// 404 (not index.html as script) so the page notices and reloads.
const conf = readFileSync(resolve(process.cwd(), "nginx.conf"), "utf8");

function location(head: string) {
  const match = conf.match(new RegExp(`^ {2}location ${head.replace(/[/.]/g, "\\$&")} \\{([\\s\\S]*?)^ {2}\\}`, "m"));
  return match?.[1] ?? "";
}

describe("nginx caching for split chunks", () => {
  it("caches /assets/ for a year as immutable and answers a missing file with 404", () => {
    const assets = location("/assets/");
    expect(assets).toContain("expires 1y;");
    expect(assets).toContain('add_header Cache-Control "public, immutable";');
    expect(assets).toContain("try_files $uri =404;");
  });

  it("revalidates the page that names the chunks", () => {
    const page = location("/");
    expect(page).toContain('add_header Cache-Control "no-cache";');
    expect(page).toContain("try_files $uri /index.html;");
  });
});
