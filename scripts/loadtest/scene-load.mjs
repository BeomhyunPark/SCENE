#!/usr/bin/env node
// SCENE load check (J6, #594). Node 22+, no packages. Runs against the load-test stack in this folder
// (compose.yaml), never against the operating server: it needs the local-only dev login.
//
//   node scene-load.mjs seed                      # event, retreat form, open applications
//   node scene-load.mjs signup --count 200        # burst of public applications, all at once
//   node scene-load.mjs publish                   # schedule + notices, after the applicants exist
//   node scene-load.mjs participants --users 200 --duration 300
//   node scene-load.mjs desks --desks 2 --duration 300
//   node scene-load.mjs day --users 200 --desks 2 --duration 300   # participants + desks + one notice
//   node scene-load.mjs ramp --steps 200,500,1000,2000,4000 --step-seconds 60
//   node scene-load.mjs login --count 200         # burst of participant sign-ins (phone + 6 digits)
//
// Options: --base http://127.0.0.1:8088 (env LOADTEST_BASE), --state .loadtest-state.json,
// --poll <seconds> overrides the server's pollAfterSeconds, --connections <n> bounds the client's pool (64). Request paths and intervals follow the
// screens: useParticipantUpdates.ts, HomeTab.tsx, updateTargets.ts, fieldRefresh.ts, useOperatorUpdates.ts.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import http from "node:http";
import https from "node:https";

const args = parseArgs(process.argv.slice(2));
const BASE = (args.base ?? process.env.LOADTEST_BASE ?? "http://127.0.0.1:8088").replace(/\/$/, "");
const STATE_FILE = args.state ?? new URL("./.loadtest-state.json", import.meta.url).pathname;
const CSRF = "loadtest-csrf";
const OWNER = "00000000-0000-4000-8000-000000000001"; // local seed owner (backend/README.md)
const SPACE = "00000000-0000-4000-8000-000000000010";
// The birth date every test applicant gives (DEC-121 §5: name + phone + birth date).
const BIRTH = "19940914";
// A bounded keep-alive pool, like cloudflared's connections to the origin (it reuses a pool, not one
// connection per phone). Without a bound the client, not the server, runs out of sockets first.
const CONNECTIONS = Number(args.connections ?? 64);
const agent = new (BASE.startsWith("https") ? https : http).Agent({ keepAlive: true, maxSockets: CONNECTIONS });

// ---------------------------------------------------------------- metrics

const samples = new Map(); // label -> { ms: number[], status: Map<string, number> }
function record(label, ms, status) {
  let s = samples.get(label);
  if (!s) samples.set(label, (s = { ms: [], status: new Map() }));
  s.ms.push(ms);
  s.status.set(String(status), (s.status.get(String(status)) ?? 0) + 1);
}
function pct(sorted, p) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}
function report(title, seconds) {
  const rows = [];
  let total = 0;
  let bad = 0;
  for (const [label, s] of [...samples.entries()].sort()) {
    const sorted = [...s.ms].sort((a, b) => a - b);
    const errors = [...s.status.entries()].filter(([k]) => !/^[23]/.test(k)).reduce((n, [, v]) => n + v, 0);
    total += sorted.length;
    bad += errors;
    rows.push({
      request: label,
      count: sorted.length,
      "rps": seconds ? +(sorted.length / seconds).toFixed(2) : undefined,
      p50: Math.round(pct(sorted, 50)),
      p95: Math.round(pct(sorted, 95)),
      p99: Math.round(pct(sorted, 99)),
      max: Math.round(sorted.at(-1) ?? 0),
      errors,
      status: [...s.status.entries()].map(([k, v]) => `${k}:${v}`).join(" "),
    });
  }
  console.log(`\n== ${title}${seconds ? ` (${seconds}s)` : ""} — ${total} requests, ${bad} errors (${total ? ((100 * bad) / total).toFixed(2) : 0}%)`);
  console.table(rows);
  const out = { title, seconds, at: new Date().toISOString(), base: BASE, rows };
  if (args.json) writeFileSync(args.json, JSON.stringify(out, null, 2));
  return out;
}
function resetMetrics() {
  samples.clear();
}

// ---------------------------------------------------------------- http

async function call(label, method, path, { cookie, body, headers = {}, ip } = {}) {
  const h = { Accept: "application/json", ...headers };
  const cookies = [cookie].filter(Boolean);
  if (method !== "GET") {
    h["Content-Type"] = "application/json";
    h["X-XSRF-TOKEN"] = CSRF;
    cookies.push(`XSRF-TOKEN=${CSRF}`);
  }
  if (cookies.length) h.Cookie = cookies.join("; ");
  // nginx turns CF-Connecting-IP into X-Forwarded-For (frontend/nginx.conf), as Cloudflare does in production.
  if (ip) h["CF-Connecting-IP"] = ip;
  const payload = body === undefined ? undefined : JSON.stringify(body);
  if (payload) h["Content-Length"] = Buffer.byteLength(payload);
  const started = performance.now();
  const res = await new Promise((resolve) => {
    const req = (BASE.startsWith("https") ? https : http).request(BASE + path, { method, headers: h, agent, timeout: 30_000 }, (r) => {
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => resolve({ status: r.statusCode, text: Buffer.concat(chunks).toString("utf8"), headers: r.headers }));
      r.on("error", (error) => resolve({ status: "ERR", error }));
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { name: "TimeoutError" })));
    req.on("error", (error) => resolve({ status: error.name === "TimeoutError" ? "TIMEOUT" : "ERR", error }));
    req.end(payload);
  });
  record(label, performance.now() - started, res.status);
  if (res.error) {
    if (args.verbose) console.error(label, res.error.message);
    return { status: res.status, json: null, setCookie: [], error: res.error };
  }
  let json = null;
  try {
    json = res.text ? JSON.parse(res.text) : null;
  } catch {}
  const sc = res.headers["set-cookie"] ?? [];
  return { status: res.status, json, setCookie: Array.isArray(sc) ? sc : [sc] };
}
function cookieFrom(setCookie, name) {
  for (const line of setCookie) {
    const m = line.match(new RegExp(`^${name}=([^;]*)`));
    if (m) return `${name}=${m[1]}`;
  }
  return null;
}
function must(res, what) {
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`${what}: ${res.status} ${JSON.stringify(res.json)}`);
  }
  return res.json;
}

async function operatorLogin() {
  const res = await call("operator login", "POST", "/api/v1/operator/auth/login", { body: { userId: OWNER } });
  must(res, "dev login (is the backend on the local profile?)");
  return cookieFrom(res.setCookie, "SCENE_SESSION");
}

// ---------------------------------------------------------------- state

function loadState() {
  if (!existsSync(STATE_FILE)) throw new Error(`no ${STATE_FILE}; run "seed" first`);
  return JSON.parse(readFileSync(STATE_FILE, "utf8"));
}
function saveState(state) {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

// ---------------------------------------------------------------- seed

// Today and the next two days in Seoul: "운영 시작" and check-in need today inside the event (DEC-111).
const DAYS = [0, 1, 2].map((d) => new Date(Date.now() + 9 * 3600_000 + d * 86400_000).toISOString().slice(0, 10));

async function seed() {
  const op = await operatorLogin();
  const ev = must(
    await call("seed", "POST", `/api/v1/operator/spaces/${SPACE}/events`, {
      cookie: op,
      body: { name: "부하 확인 수련회", startDate: DAYS[0], endDate: DAYS.at(-1), place: "수양관", eventType: "RETREAT" },
    }),
    "create event",
  );
  const eventId = ev.eventId;
  must(await call("seed", "POST", `/api/v1/operator/events/${eventId}/activate`, { cookie: op, body: { expectedLifecycleVersion: 0 } }), "activate");
  const form = must(await call("seed", "POST", `/api/v1/operator/events/${eventId}/forms`, { cookie: op, body: {} }), "create form");
  const formId = form.formId;
  // A retreat form like the real one (DEC-070): gender, groups, partial attendance by range, meals, transport.
  must(
    await call("seed", "PUT", `/api/v1/operator/events/${eventId}/forms/${formId}/setup`, {
      cookie: op,
      body: {
        gender: true,
        middleGroup: true,
        cell: true,
        middleGroups: ["1중그룹", "2중그룹", "3중그룹", "4중그룹"],
        cells: ["1셀", "2셀", "3셀", "4셀", "5셀", "6셀"],
        attendance: { partial: true, worshipOnly: true, mode: "RANGE", noLodging: true },
        schedule: [
          { breakfast: false, lunch: false, dinner: true, worship: true },
          { breakfast: true, lunch: true, dinner: true, worship: true },
          { breakfast: true, lunch: true, dinner: false, worship: false },
        ],
        transport: { groupBus: true, worshipShuttle: true, car: true, publicTransit: true, support: true, partialByTime: true },
      },
    }),
    "form setup",
  );
  must(
    await call("seed", "PUT", `/api/v1/operator/events/${eventId}/forms/${formId}/completion-notice`, {
      cookie: op,
      body: { completionNotice: "참가비 계좌: 부하 확인용" },
    }),
    "completion notice",
  );
  must(
    await call("seed", "PATCH", `/api/v1/operator/events/${eventId}/forms/${formId}`, { cookie: op, body: { acceptingApplications: true } }),
    "open applications",
  );
  saveState({ eventId, formId, participants: [] });
  console.log(`seeded event ${eventId}, form ${formId}`);
}

// ---------------------------------------------------------------- application answers

function visible(cond, answers) {
  if (!cond) return true;
  if (cond.anyOf) return cond.anyOf.some((c) => visible(c, answers));
  const a = answers.get(cond.fieldId);
  if (!a) return false;
  if ("equals" in cond) return a.value === cond.equals;
  const chosen = a.optionIds ?? (a.optionId ? [a.optionId] : []);
  return chosen.some((id) => cond.optionIds.includes(id));
}
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Answers a person could give: walks the form in order and answers what is shown, like the screen. */
function answersFor(fields, n) {
  const values = new Map();
  const out = [];
  for (const f of [...fields].sort((a, b) => a.position - b.position)) {
    if (f.hidden || !visible(f.showWhen, values)) continue;
    const c = f.config ?? {};
    const options = (c.options ?? []).filter((o) => !o.hidden && visible(o.showWhen, values));
    let value;
    if (f.systemKey === "NAME") value = { text: `부하${String(n).padStart(4, "0")}` };
    else if (f.systemKey === "PHONE") value = { text: `010-9${String(Math.floor(n / 10000)).padStart(3, "0")}-${String(n % 10000).padStart(4, "0")}` };
    else if (f.systemKey === "COHORT") value = { text: String(90 + (n % 10)) };
    else if (f.answerType === "SINGLE_CHOICE" || f.answerType === "DROPDOWN") {
      if (!options.length) continue;
      let o = pick(options);
      if (f.presetKey === "DEPARTURE_SLOT") {
        // Departure is not before arrival (DEC-074): pick from the arrival's position on.
        const arrival = [...values.values()].find((v) => v.arrival)?.optionId;
        const i = Math.max(0, options.findIndex((x) => x.optionId === arrival));
        o = pick(options.slice(i));
      }
      value = { optionId: o.optionId };
      values.set(f.fieldId, { ...value, arrival: f.presetKey === "ARRIVAL_SLOT" });
      out.push({ fieldId: f.fieldId, value });
      continue;
    } else if (f.answerType === "MULTI_CHOICE") {
      const min = c.minSelect ?? 0;
      if (!options.length || (!f.required && min === 0 && Math.random() < 0.5)) continue;
      const take = Math.max(min, 1, Math.min(options.length, c.maxSelect ?? options.length, Math.ceil(options.length / 2)));
      value = { optionIds: [...options].sort(() => Math.random() - 0.5).slice(0, take).map((o) => o.optionId) };
    } else if (f.answerType === "YES_NO") value = { value: true };
    else if (f.answerType === "NUMBER") value = { number: c.min ?? 1 };
    else if (f.answerType === "DATE") value = c.includeTime ? { dateTime: `${DAYS[0]}T18:00` } : { date: DAYS[0] };
    else if (f.answerType === "DATE_RANGE") value = c.includeTime ? { start: `${DAYS[0]}T18:00`, end: `${DAYS.at(-1)}T12:00` } : { start: DAYS[0], end: DAYS.at(-1) };
    else if (f.answerType === "SHORT_TEXT" || f.answerType === "LONG_TEXT") {
      if (!f.required && Math.random() < 0.7) continue;
      value = { text: c.format === "PHONE" ? "010-0000-0000" : c.format === "DIGITS" ? "1" : "부하 확인" };
    } else continue;
    values.set(f.fieldId, value);
    out.push({ fieldId: f.fieldId, value });
  }
  return out;
}

// ---------------------------------------------------------------- scenario 2: signup burst

async function signup() {
  const state = loadState();
  const count = Number(args.count ?? 200);
  const spread = Number(args.spread ?? 0); // seconds over which the burst arrives; 0 = all at once
  const sameIp = Boolean(args["same-ip"]);
  const start = state.participants.length;
  const formPath = `/api/v1/public/events/${state.eventId}/forms/${state.formId}`;
  // Every applicant opens the form first, as the screen does.
  resetMetrics();
  const t0 = performance.now();
  const results = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      if (spread) await sleep(Math.random() * spread * 1000);
      const n = start + i + 1;
      const ip = sameIp ? "198.51.100.1" : `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
      const form = await call("GET public form", "GET", formPath, { ip });
      if (form.status !== 200 || !Array.isArray(form.json?.fields)) {
        if (args.verbose) console.error("form", form.status, form.error?.message ?? "");
        return null;
      }
      const answers = answersFor(form.json.fields, n);
      const res = await call("POST application", "POST", `${formPath}/applications`, { ip, body: { answers, birthDate: BIRTH } });
      if (res.status !== 201 && res.status !== 200) {
        if (args.verbose) console.error(res.status, JSON.stringify(res.json));
        return null;
      }
      const name = answers.find((a) => a.value.text?.startsWith("부하"))?.value.text;
      const phone = answers.find((a) => a.value.text?.startsWith("010-9"))?.value.text;
      return { participantId: res.json.participantId, name, phone, cookie: cookieFrom(res.setCookie, "SCENE_PSESSION") };
    }),
  );
  const seconds = +((performance.now() - t0) / 1000).toFixed(1);
  const ok = results.filter(Boolean);
  state.participants.push(...ok);
  saveState(state);
  report(`signup burst: ${count} applicants${spread ? ` over ${spread}s` : " at once"}${sameIp ? ", one IP" : ""}; done in ${seconds}s, ${ok.length} saved`);
}

// ---------------------------------------------------------------- sign-in burst

async function login() {
  const state = loadState();
  const count = Math.min(Number(args.count ?? 200), state.participants.length);
  resetMetrics();
  const t0 = performance.now();
  await Promise.all(
    state.participants.slice(0, count).map(async (p, i) => {
      const res = await call("POST participant-session", "POST", `/api/v1/public/events/${state.eventId}/participant-sessions`, {
        ip: `10.200.${(i >> 8) & 255}.${i & 255}`,
        body: { name: p.name, phone: p.phone, birthDate: BIRTH },
      });
      const c = cookieFrom(res.setCookie, "SCENE_PSESSION");
      if (c) p.cookie = c;
    }),
  );
  saveState(state);
  report(`sign-in burst: ${count} at once; done in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
}

// ---------------------------------------------------------------- one Wi-Fi: everyone behind one address

/**
 * The retreat venue's Wi-Fi: every phone shows the server one address. Checks each per-address
 * limit with the mistakes people really make there, then whether the next, correct person still
 * gets in. Needs "signup" first (the people who already applied).
 */
async function wifi() {
  const state = loadState();
  const op = await operatorLogin();
  const ev = `/api/v1/operator/events/${state.eventId}`;
  const ip = String(args.ip ?? "198.51.100.77");
  const typos = Number(args.typos ?? 25);
  const out = [];
  const status = (r) => `${r.status}${r.json?.code ? " " + r.json.code : ""}`;

  // 1. The short address /e/{code} typed from a screen: some typos, then a correct one.
  const code = must(await call("setup", "GET", `${ev}/entry`, { cookie: op }), "entry code").code;
  const misses = [];
  for (let i = 0; i < typos; i++) misses.push((await call("GET entry (typo)", "GET", `/api/v1/public/entries/ZZZ${String(i).padStart(3, "0")}`, { ip })).status);
  const right = await call("GET entry (right)", "GET", `/api/v1/public/entries/${code}`, { ip });
  out.push({ case: `short address: ${typos} typos, then the right one`, "first 429 at typo": misses.indexOf(429) + 1 || "-", "right one": status(right) });

  // 2. Sign-in with a wrong birth date from many different phones, then a right one.
  const people = state.participants.slice(0, Math.min(state.participants.length, Number(args.signins ?? 200)));
  const wrong = await Promise.all(
    people.slice(0, Math.floor(people.length * 0.3)).map((p) =>
      call("POST sign-in (typo)", "POST", `/api/v1/public/events/${state.eventId}/participant-sessions`, { ip, body: { name: p.name, phone: p.phone, birthDate: "19990101" } }),
    ),
  );
  const ok = await call("POST sign-in (right)", "POST", `/api/v1/public/events/${state.eventId}/participant-sessions`, {
    ip,
    body: { name: people.at(-1).name, phone: people.at(-1).phone, birthDate: BIRTH },
  });
  out.push({ case: `sign-in: ${wrong.length} wrong birth dates, then a right one`, "first 429 at typo": wrong.findIndex((r) => r.status === 429) + 1 || "-", "right one": status(ok) });

  // 3. People who already applied apply again with a different birth date (409), then a new person.
  const formPath = `/api/v1/public/events/${state.eventId}/forms/${state.formId}`;
  const form = must(await call("setup", "GET", formPath, { ip }), "form");
  const again = [];
  for (let i = 0; i < typos + 10; i++) {
    const n = 1 + i; // the first applicants of "signup"
    again.push(await call("POST apply again (409)", "POST", `${formPath}/applications`, { ip, body: { answers: answersFor(form.fields, n), birthDate: "19990101" } }));
  }
  const fresh = await call("POST apply (new person)", "POST", `${formPath}/applications`, { ip, body: { answers: answersFor(form.fields, 900000 + Math.floor(Math.random() * 9999)), birthDate: BIRTH } });
  out.push({ case: `apply again: ${again.length} already-applied answers, then a new person`, "first 429 at typo": again.findIndex((r) => r.status === 429) + 1 || "-", "right one": status(fresh) });

  console.log(`\n== one Wi-Fi address ${ip}`);
  console.table(out);
  if (args.json) writeFileSync(args.json, JSON.stringify(out, null, 2));
}

// ---------------------------------------------------------------- publish (schedule + notices)

async function publish() {
  const state = loadState();
  const op = await operatorLogin();
  const ev = `/api/v1/operator/events/${state.eventId}`;
  const items = [
    [1, "16:00", "도착·등록", "OTHER"], [1, "18:00", "저녁", "MEAL"], [1, "19:30", "저녁 집회", "WORSHIP"],
    [2, "08:00", "아침", "MEAL"], [2, "09:30", "오전 집회", "WORSHIP"], [2, "12:00", "점심", "MEAL"],
    [2, "14:00", "조별 모임", "GROUP"], [2, "18:00", "저녁", "MEAL"], [2, "19:30", "저녁 집회", "WORSHIP"],
    [3, "08:00", "아침", "MEAL"], [3, "10:00", "폐회 예배", "WORSHIP"], [3, "12:00", "점심", "MEAL"],
  ];
  let boardVersion = 0;
  for (const [day, startTime, title, category] of items) {
    const res = await call("seed", "POST", `${ev}/schedule/items`, { cookie: op, body: { day, startTime, title, category, place: "대강당", audience: [{ type: "ALL" }] } });
    boardVersion = must(res, "schedule item").boardVersion;
  }
  must(await call("seed", "POST", `${ev}/schedule/publish`, { cookie: op, body: { expectedBoardVersion: boardVersion, notify: true } }), "schedule publish");
  for (let i = 1; i <= 3; i++) {
    must(
      await call("seed", "POST", `${ev}/notices`, {
        cookie: op,
        body: { title: `안내 ${i}`, body: "부하 확인용 공지입니다.\n".repeat(5), important: i === 1, pinned: i === 1, audience: [{ type: "ALL" }], publish: true },
      }),
      "notice",
    );
  }
  console.log("published 12 schedule items and 3 notices");
}

// ---------------------------------------------------------------- scenario 1: participants

const P = "/api/v1/participant";
// updateTargets.ts: which reads a changed key reloads (the home tab's cards are on screen).
const RELOADS = {
  home: ["home"],
  schedule: ["schedule"],
  notices: ["notices"],
  group: ["group", "notices", "schedule"],
  rooms: ["rooms", "group"],
  checkIn: ["check-in"],
  application: [],
};
const PATHS = { home: `${P}/home`, schedule: `${P}/schedule`, notices: `${P}/notices`, group: `${P}/group`, rooms: `${P}/rooms`, "check-in": `${P}/check-in` };

async function participant(cookie, until, stop) {
  // Opening the home tab (HomeTab.tsx, RETREAT: all cards): home, then each card's own read.
  const home = await call("GET home", "GET", PATHS.home, { cookie });
  await Promise.all(["schedule", "notices", "check-in", "group", "rooms"].map((k) => call(`GET ${k}`, "GET", PATHS[k], { cookie })));
  let last = home.json?.updates ?? null;
  let poll = Number(args.poll ?? last?.pollAfterSeconds ?? 25);
  while (!stop.done && Date.now() < until) {
    await sleep(poll * (0.8 + Math.random() * 0.4) * 1000); // ±20%, as useParticipantUpdates
    if (stop.done || Date.now() >= until) break;
    const res = await call("GET updates", "GET", `${P}/updates`, { cookie });
    if (res.status !== 200) continue;
    const next = res.json;
    if (!args.poll) poll = next.pollAfterSeconds;
    if (last) {
      const reads = new Set();
      for (const [key, targets] of Object.entries(RELOADS)) if (last[key] !== undefined && last[key] !== next[key]) targets.forEach((t) => reads.add(t));
      await Promise.all([...reads].map((k) => call(`GET ${k}`, "GET", PATHS[k], { cookie })));
    }
    last = next;
  }
}

function startParticipants(state, users, seconds, stop) {
  const cookies = state.participants.map((p) => p.cookie).filter(Boolean);
  if (!cookies.length) throw new Error("no participant sessions; run signup first");
  const until = Date.now() + seconds * 1000;
  // Screens are opened over the first period, not all in the same millisecond.
  const open = Number(args.poll ?? 25) * 1000;
  return Promise.all(
    Array.from({ length: users }, async (_, i) => {
      await sleep(Math.random() * open);
      return participant(cookies[i % cookies.length], until, stop);
    }),
  );
}

async function participants() {
  const state = loadState();
  const users = Number(args.users ?? 200);
  const seconds = Number(args.duration ?? 300);
  resetMetrics();
  await startParticipants(state, users, seconds, { done: false });
  report(`participants: ${users} screens open`, seconds);
}

// ---------------------------------------------------------------- scenario 3: desks

async function desk(state, op, codes, until, stop) {
  const ev = `/api/v1/operator/events/${state.eventId}`;
  const pages = Number(args["roster-pages"] ?? 2);
  const readRoster = () => Promise.all(Array.from({ length: pages }, (_, page) => call("GET check-in-roster", "GET", `${ev}/check-in-roster?page=${page}&size=50`, { cookie: op })));
  const readSummary = () => call("GET check-ins/summary", "GET", `${ev}/check-ins/summary`, { cookie: op });
  await Promise.all([readSummary(), readRoster(), call("GET operator updates", "GET", `${ev}/updates`, { cookie: op })]);
  const checkInEvery = Number(args["check-in-every"] ?? 6) * 1000;
  const loops = [
    // fieldRefresh.ts: every 10 s, the summary and the loaded roster pages.
    (async () => {
      while (!stop.done && Date.now() < until) {
        await sleep(10_000);
        await Promise.all([readSummary(), readRoster()]);
      }
    })(),
    // useOperatorUpdates.ts: the badge, about every 15 s.
    (async () => {
      while (!stop.done && Date.now() < until) {
        await sleep(15_000 * (0.8 + Math.random() * 0.4));
        await call("GET operator updates", "GET", `${ev}/updates`, { cookie: op });
      }
    })(),
    // A person at the desk every few seconds: QR scan, then the screen reloads summary and roster.
    (async () => {
      while (!stop.done && Date.now() < until) {
        await sleep(checkInEvery * (0.5 + Math.random()));
        const code = codes.pop();
        if (!code) continue;
        await call("POST check-in", "POST", `${ev}/check-ins`, { cookie: op, headers: { "Idempotency-Key": crypto.randomUUID() }, body: { mode: "QR", code } });
        await Promise.all([readSummary(), readRoster()]);
      }
    })(),
  ];
  await Promise.all(loops);
}

async function startDesks(state, desks, seconds, stop) {
  // The QR each participant shows (GET /participant/check-in).
  const codes = [];
  for (const p of state.participants) {
    if (!p.cookie) continue;
    const res = await call("setup", "GET", `${P}/check-in`, { cookie: p.cookie });
    if (res.json?.code && !res.json.checkedIn) codes.push(res.json.code);
  }
  samples.delete("setup");
  const until = Date.now() + seconds * 1000;
  const ops = [];
  for (let i = 0; i < desks; i++) ops.push(await operatorLogin());
  samples.delete("operator login");
  return Promise.all(ops.map((op) => desk(state, op, codes, until, stop)));
}

async function desks() {
  const state = loadState();
  const n = Number(args.desks ?? 2);
  const seconds = Number(args.duration ?? 300);
  resetMetrics();
  await startDesks(state, n, seconds, { done: false });
  report(`desks: ${n} desks`, seconds);
}

// ---------------------------------------------------------------- retreat day: all together

async function day() {
  const state = loadState();
  const users = Number(args.users ?? 200);
  const n = Number(args.desks ?? 2);
  const seconds = Number(args.duration ?? 300);
  resetMetrics();
  const stop = { done: false };
  const op = await operatorLogin();
  samples.delete("operator login");
  // Halfway through, an operator publishes a notice: every open screen reloads notices.
  const notice = (async () => {
    await sleep((seconds / 2) * 1000);
    await call("POST notice (publish)", "POST", `/api/v1/operator/events/${state.eventId}/notices`, {
      cookie: op,
      body: { title: "저녁 집회 장소 변경", body: "대강당으로 모여 주세요.", important: true, audience: [{ type: "ALL" }], publish: true },
    });
  })();
  await Promise.all([startParticipants(state, users, seconds, stop), startDesks(state, n, seconds, stop), notice]);
  report(`retreat day: ${users} screens + ${n} desks + 1 notice`, seconds);
}

// ---------------------------------------------------------------- ramp: where it breaks

async function ramp() {
  const state = loadState();
  const steps = String(args.steps ?? "200,500,1000,2000,4000").split(",").map(Number);
  const seconds = Number(args["step-seconds"] ?? 60);
  const summary = [];
  for (const users of steps) {
    resetMetrics();
    // Each step opens its screens over one period and then polls; measure only the steady part.
    const stop = { done: false };
    const run = startParticipants(state, users, seconds + Number(args.poll ?? 25), stop);
    await sleep(Number(args.poll ?? 25) * 1000);
    resetMetrics();
    await run;
    const r = report(`ramp: ${users} screens`, seconds);
    const u = r.rows.find((x) => x.request === "GET updates") ?? {};
    const all = r.rows.reduce((a, x) => ({ n: a.n + x.count, e: a.e + x.errors }), { n: 0, e: 0 });
    summary.push({ users, "updates rps": u.rps, p50: u.p50, p95: u.p95, p99: u.p99, "error %": all.n ? +((100 * all.e) / all.n).toFixed(2) : 0 });
  }
  console.log("\n== ramp summary (GET updates)");
  console.table(summary);
  if (args.json) writeFileSync(args.json, JSON.stringify(summary, null, 2));
}

// ---------------------------------------------------------------- main

if (args.json) mkdirSync(dirname(args.json), { recursive: true });

function parseArgs(list) {
  const out = { _: [] };
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.startsWith("--")) out._.push(a);
    else if (i + 1 < list.length && !list[i + 1].startsWith("--")) out[a.slice(2)] = list[++i];
    else out[a.slice(2)] = true;
  }
  return out;
}

const commands = { seed, signup, login, wifi, publish, participants, desks, day, ramp };
const cmd = commands[args._[0]];
if (!cmd) {
  console.error(`usage: node scene-load.mjs <${Object.keys(commands).join("|")}> [options]`);
  process.exit(2);
}
await cmd();
