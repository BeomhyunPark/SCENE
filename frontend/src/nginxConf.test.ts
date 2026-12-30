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

// #1020: the backend trusts Forwarded over X-Forwarded-For, so every proxy block that reaches it must
// drop the client's Forwarded header; otherwise per-address limits can be sidestepped.
describe("nginx.conf backend proxy blocks", () => {
  const all = locations(readFileSync(NGINX_CONF, "utf8")).filter((l) => /proxy_pass/.test(l.body));

  it("finds the proxy blocks", () => {
    expect(all.length).toBeGreaterThanOrEqual(4);
  });

  for (const loc of all) {
    it(`location ${loc.head} drops the client Forwarded header`, () => {
      expect(loc.body).toContain('proxy_set_header Forwarded "";');
    });
  }
});

// #1020: name-tag template save (8 images x 1.5 MB as base64, about 17 MB) and the AI calls (a photo
// up to 3 MB each, and a model wait up to 90 s) need more than the 1 MB / 30 s of the general /api/.
describe("nginx.conf name-tag template", () => {
  const loc = locations(readFileSync(NGINX_CONF, "utf8")).find((l) =>
    l.head.includes("name-tag-template"),
  );

  it("has its own location for save and AI", () => {
    expect(loc).toBeDefined();
    for (const p of ["name-tag-template", "suggest", "reference"]) expect(loc?.head).toContain(p);
  });

  it("allows the saved template size", () => {
    const m = /client_max_body_size (\d+)m;/.exec(loc?.body ?? "");
    expect(Number(m?.[1])).toBeGreaterThanOrEqual(18);
  });

  it("lets a design saved by kind (DEC-186) through with the same size, and nothing under it", () => {
    const at = new RegExp(loc!.head.slice(1).trim());
    expect(at.test("/api/v1/operator/events/e1/designs/hall-screen")).toBe(true);
    expect(at.test("/api/v1/operator/events/e1/designs/hall-screen/x")).toBe(false);
  });

  it("waits longer than the 85 s model call but under Cloudflare's 100 s", () => {
    const m = /proxy_read_timeout (\d+)s;/.exec(loc?.body ?? "");
    expect(Number(m?.[1])).toBeGreaterThan(85);
    expect(Number(m?.[1])).toBeLessThan(100);
  });
});

// #1182: every AI path waits past the backend's one 85 s model call (AiProperties.MAX_TIMEOUT) and
// still under Cloudflare's 100 s, so the operator sees the app's own "다시 시도" message, not a
// gateway page. 조 자동 편성 stays on the general /api/ (20 s, then the rule distribution).
describe("nginx.conf AI paths", () => {
  const all = locations(readFileSync(NGINX_CONF, "utf8"));
  const find = (path: string) =>
    all.find((l) => l.head.startsWith("~") && new RegExp(l.head.slice(1).trim()).test(path));

  for (const path of [
    "/api/v1/operator/events/e1/notice-polish",
    "/api/v1/operator/events/e1/task-suggest",
    "/api/v1/operator/events/e1/tasks/t1/checklist-suggest",
    "/api/v1/operator/events/e1/tasks/checklist-suggest",
    "/api/v1/operator/events/e1/retrospective-draft",
    "/api/v1/operator/events/e1/ask",
    "/api/v1/operator/events/e1/next-steps/ask",
    "/api/v1/operator/events/e1/roster-sheet/chat",
    "/api/v1/operator/events/e1/one-line",
    "/api/v1/operator/events/e1/questions/q1/answer-draft",
    "/api/v1/operator/events/e1/schedule-paste",
    "/api/v1/operator/events/e1/schedule-draft/stream",
    "/api/v1/operator/events/e1/form-import",
    "/api/v1/operator/spaces/s1/event-plan/stream",
    "/api/v1/operator/events/e1/name-tag-template/ai/suggest",
  ]) {
    it(`${path} waits 86-99 s`, () => {
      const m = /proxy_read_timeout (\d+)s;/.exec(find(path)?.body ?? "");
      expect(Number(m?.[1])).toBeGreaterThan(85);
      expect(Number(m?.[1])).toBeLessThan(100);
    });
  }

  it("leaves the rest of the API at 30 s", () => {
    expect(find("/api/v1/operator/events/e1/groups/auto-assign")).toBeUndefined();
    expect(find("/api/v1/operator/events/e1/tasks")).toBeUndefined();
    expect(find("/api/v1/operator/events/e1/roster-sheet")).toBeUndefined();
    expect(find("/api/v1/operator/events/e1/one-line/apply")).toBeUndefined();
  });
});

// DEC-174: only messengers' link readers get the event's own card; people, KakaoTalk's browser included, get the app.
describe("nginx.conf link previews", () => {
  const conf = readFileSync(NGINX_CONF, "utf8");
  const all = locations(conf);
  const reader = new RegExp(/"~\*(\([^"]+\))" 1;/.exec(conf)?.[1] ?? "^$", "i");

  it.each([
    "facebookexternalhit/1.1;kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984",
    "facebookexternalhit/1.1;line-poker/1.0",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "TelegramBot (like TwitterBot)",
  ])("sends %s to the preview page", (agent) => {
    expect(reader.test(agent)).toBe(true);
  });

  it.each([
    "Mozilla/5.0 (Linux; Android 15; SM-S921N) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36;KAKAOTALK 2410900",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 KAKAOTALK 10.9.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
  ])("gives %s the app", (agent) => {
    expect(reader.test(agent)).toBe(false);
  });

  it("covers the event's addresses and falls back to index.html", () => {
    const pages = all.find((l) => l.head === "~ ^/(e|apply|participate)/");
    expect(pages?.body).toContain("rewrite ^ /link-preview$uri last;");
    expect(pages?.body).toContain("try_files $uri /index.html;");
    const preview = all.find((l) => l.head === "/link-preview/");
    expect(preview?.body).toContain("internal;");
    expect(preview?.body).toContain("proxy_intercept_errors on;");
    expect(preview?.body).toMatch(/error_page 400 [\d ]*404 [\d ]*429 [\d ]*504 =200 \/index\.html;/);
  });

  it("allows the poster's size", () => {
    const save = all.find((l) => l.head.includes("share-card/poster"));
    // 2.5 MB and 0.8 MB as base64.
    expect(Number(/client_max_body_size (\d+)m;/.exec(save?.body ?? "")?.[1])).toBeGreaterThanOrEqual(5);
  });
});

// #1508: a notice is saved with up to five photos as base64 (5 x 3 MB, about 20 MB); its commands are not.
describe("nginx.conf notice photos", () => {
  const all = locations(readFileSync(NGINX_CONF, "utf8"));
  const find = (path: string) =>
    all.find((l) => l.head.startsWith("~") && new RegExp(l.head.slice(1).trim()).test(path));
  const notices = "/api/v1/operator/events/e1/notices";
  const id = "0b9f7c1e-1111-4222-8333-abcdefabcdef";

  for (const path of [notices, `${notices}/${id}`]) {
    it(`${path} takes five photos`, () => {
      const m = /client_max_body_size (\d+)m;/.exec(find(path)?.body ?? "");
      expect(Number(m?.[1])).toBeGreaterThanOrEqual(21);
    });
  }

  it("leaves the commands and the photos themselves on the general /api/", () => {
    for (const path of ["publish", "remind", `photos/${id}`]) expect(find(`${notices}/${id}/${path}`)).toBeUndefined();
    expect(find(`${notices}/audience-options`)).toBeUndefined();
  });
});
