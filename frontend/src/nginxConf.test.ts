import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// #789: nginx drops every inherited add_header once a location sets its own. So each location that
// answers by itself (not proxy_pass) and sets add_header must repeat the three security headers.
// vitest runs from frontend/ (package.json scripts, CI working-directory).
const NGINX_CONF = resolve(process.cwd(), "nginx.conf");
const SECURITY = [
  "X-Content-Type-Options nosniff always",
  "Referrer-Policy strict-origin-when-cross-origin always",
  "X-Frame-Options DENY always",
];

function locations(conf: string) {
  const out: { head: string; body: string }[] = [];
  const re = /^ {2}location\s+([^{]+)\{([\s\S]*?)^ {2}\}/gm;
  for (const m of conf.matchAll(re)) out.push({ head: m[1].trim(), body: m[2] });
  return out;
}

describe("nginx.conf security headers", () => {
  const conf = readFileSync(NGINX_CONF, "utf8");
  const all = locations(conf);

  it("finds the locations", () => {
    expect(all.length).toBeGreaterThanOrEqual(8);
  });

  it("server level keeps the three headers", () => {
    const server = conf.split(/^ {2}location/m)[0];
    for (const h of SECURITY) expect(server).toContain(`add_header ${h};`);
  });

  for (const loc of all) {
    if (!/add_header/.test(loc.body) || /proxy_pass/.test(loc.body)) continue;
    it(`location ${loc.head} repeats the security headers`, () => {
      for (const h of SECURITY) expect(loc.body).toContain(`add_header ${h};`);
    });
  }
});

describe("nginx.conf manifests", () => {
  const all = locations(readFileSync(NGINX_CONF, "utf8"));

  // #986: the operator install manifest is served like the participant one (exact match, not index.html).
  for (const name of ["/manifest.webmanifest", "/operator.webmanifest"]) {
    it(`serves ${name} as a manifest, never cached`, () => {
      const loc = all.find((l) => l.head === `= ${name}`);
      expect(loc?.body).toContain("default_type application/manifest+json;");
      expect(loc?.body).toContain('add_header Cache-Control "no-cache" always;');
      expect(loc?.body).toContain("try_files $uri =404;");
    });
  }
});
