// D7 (#582, DEC-098) 확인: 로컬 실제 서버(local 프로필, VAPID 키 넣음) + 빌드 결과물(serve.cjs) + Chromium 390 폭.
// 실제 푸시 서비스(FCM·Apple) 대신 이 스크립트가 https://localhost(443)에 가짜 푸시 서비스를 띄운다.
// 서버가 보낸 요청의 VAPID 서명을 확인하고 RFC 8291로 복호화한 뒤, 브라우저 DevTools 프로토콜
// (ServiceWorker.deliverPushMessage)로 참가자 서비스 워커에 push 이벤트를 넣는다. 브라우저 구독은
// 헤드리스 Chromium이 FCM에 닿지 않아 pushManager.subscribe를 가짜로 바꿨다(허용을 켤 때만 묻는 것은
// PushSwitch.test.tsx). Usage: node flow.cjs <outDir> <pushKey> <pushCert>
const { chromium } = require("playwright");
const crypto = require("crypto");
const https = require("https");
const fs = require("fs");
const { execSync } = require("child_process");
const [OUT, KEY, CERT] = process.argv.slice(2);
const APP = "http://localhost:4173";
const OWNER = "00000000-0000-4000-8000-000000000001";
const H = { "X-XSRF-TOKEN": "dev-csrf" };
const log = [];
const t0 = Date.now();
const mark = (step, extra = "") => {
  const line = `${((Date.now() - t0) / 1000).toFixed(1)}s ${step}${extra ? " — " + extra : ""}`;
  log.push(line);
  console.log(line);
};
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" };
const b64u = (buf) => Buffer.from(buf).toString("base64url");
const sql = (q) => execSync(`docker exec scene-pg psql -U scene -d scene -tAc "${q}"`).toString().trim();
async function api(ctx, method, p, data) {
  const res = await ctx.request.fetch(`${APP}${p}`, { method, headers: H, data });
  const text = await res.text();
  if (res.status() >= 300) throw new Error(`${method} ${p} ${res.status()} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
// 서비스 워커가 띄운 알림. waitForFunction은 async 조건을 기다리지 않아 직접 돈다.
const notifications = (page) => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: n.data?.url })));
async function until(check, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    const value = await check();
    if (value) return value;
  }
  return null;
}

// ---- 가짜 브라우저 구독 키 (휴대폰마다) ----
function device(name, mode = "ok") {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { name, mode, ecdh, auth, endpoint: `https://localhost/push/${name}`, json: { endpoint: `https://localhost/push/${name}`, expirationTime: null, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } } };
}
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();
function decrypt(dev, body) {
  const salt = body.subarray(0, 16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const ct = body.subarray(21 + idlen);
  const prkKey = hmac(dev.auth, dev.ecdh.computeSecret(asPublic));
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), dev.ecdh.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const decipher = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ct.subarray(ct.length - 16));
  const padded = Buffer.concat([decipher.update(ct.subarray(0, ct.length - 16)), decipher.final()]);
  if (padded[padded.length - 1] !== 2) throw new Error("not a last record");
  return padded.subarray(0, padded.length - 1).toString("utf8");
}
function verifyVapid(header) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(header ?? "");
  if (!m) return "no vapid header";
  const [h, c, s] = m[1].split(".");
  const raw = Buffer.from(m[2], "base64url");
  const key = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33)) }, format: "jwk" });
  const ok = crypto.verify("sha256", Buffer.from(`${h}.${c}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
  const claims = JSON.parse(Buffer.from(c, "base64url").toString());
  return `서명 ${ok ? "맞음" : "틀림"} · aud ${claims.aud} · sub ${claims.sub} · exp ${Math.round((claims.exp * 1000 - Date.now()) / 3600e3)}시간 뒤`;
}

(async () => {
  const devices = new Map();
  const received = [];
  let deliver = async () => {};
  const server = https.createServer({ key: fs.readFileSync(KEY), cert: fs.readFileSync(CERT) }, (req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const name = req.url.split("/").pop();
      const dev = devices.get(name);
      if (!dev || dev.mode === "gone") {
        received.push({ name, status: 410 });
        res.writeHead(410).end();
        return;
      }
      const message = decrypt(dev, Buffer.concat(chunks));
      received.push({ name, status: 201, message, headers: { ttl: req.headers.ttl, encoding: req.headers["content-encoding"], urgency: req.headers.urgency }, vapid: verifyVapid(req.headers.authorization) });
      res.writeHead(201).end();
      await deliver(dev, message);
    });
  });
  await new Promise((r) => server.listen(443, r));

  // 기본 headless-shell은 알림 권한을 늘 거절한다: 새 headless 모드(channel "chromium")를 쓴다.
  const browser = await chromium.launch({ channel: "chromium" });
  const ctx = async (options) => {
    const c = await browser.newContext(options);
    await c.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
    return c;
  };

  // ---- 운영자(API): 행사·신청서·일정 공개 ----
  const op = await ctx({});
  await api(op, "POST", "/api/v1/operator/auth/login", { userId: OWNER });
  const spaces = await api(op, "GET", "/api/v1/operator/spaces");
  const spaceId = (spaces.items ?? spaces)[0].spaceId;
  const today = new Date(Date.now() + 9 * 3600e3);
  const day = (offset) => new Date(today.getTime() + offset * 86400e3).toISOString().slice(0, 10);
  const { eventId } = await api(op, "POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "2027 청년부 겨울수련회", eventType: "RETREAT", startDate: day(0), endDate: day(2), place: "양평 수양관" });
  const ev = `/api/v1/operator/events/${eventId}`;
  const { formId } = await api(op, "POST", `${ev}/forms`, {});
  const detail = await api(op, "GET", ev);
  await api(op, "POST", `${ev}/activate`, { expectedLifecycleVersion: detail.lifecycleVersion });
  await api(op, "PATCH", `${ev}/forms/${formId}`, { acceptingApplications: true });
  const ids = {};
  for (const f of (await api(op, "GET", `${ev}/forms/${formId}`)).fields) { const k = f.presetKey ?? f.systemKey; if (k) ids[k] = f.fieldId; }
  const items = [];
  for (const item of [
    { day: 1, startTime: "15:00", endTime: "16:00", title: "도착·등록", place: "본관 로비", category: "MOVE" },
    { day: 1, startTime: "19:30", endTime: "21:00", title: "저녁 집회", place: "대강당", category: "WORSHIP" },
  ]) items.push(await api(op, "POST", `${ev}/schedule/items`, { ...item, audience: [{ type: "ALL" }] }));
  let board = await api(op, "GET", `${ev}/schedule`);
  await api(op, "POST", `${ev}/schedule/publish`, { expectedBoardVersion: board.boardVersion, notify: false });
  mark("운영자 준비", `${eventId} · 일정 2개 공개(알림 없이)`);

  // ---- 참가자 휴대폰 ----
  const phoneA = device("phone-a");
  const tabletA = device("tablet-a", "gone"); // 푸시 서비스가 "없는 구독"(410)이라 답할 기기
  devices.set(phoneA.name, phoneA);
  devices.set(tabletA.name, tabletA);
  const p = await ctx(phone);
  await p.grantPermissions(["notifications"], { origin: APP });
  // 헤드리스 Chromium은 FCM에 닿지 않는다: subscribe·getSubscription·unsubscribe만 가짜로, 나머지(권한·서비스 워커·알림 표시)는 진짜다.
  await p.addInitScript((sub) => {
    const KEY = "d7.fakeSubscription";
    const make = (json) => ({ endpoint: json.endpoint, options: { applicationServerKey: window.__d7Key ?? null, userVisibleOnly: true }, toJSON: () => json, unsubscribe: async () => { localStorage.removeItem(KEY); window.__d7Unsubscribed = (window.__d7Unsubscribed ?? 0) + 1; return true; } });
    PushManager.prototype.getSubscription = async function () { const raw = localStorage.getItem(KEY); return raw ? make(JSON.parse(raw)) : null; };
    PushManager.prototype.subscribe = async function (options) { window.__d7Key = options.applicationServerKey.buffer; localStorage.setItem(KEY, JSON.stringify(sub)); return make(sub); };
  }, phoneA.json);
  const answers = [{ fieldId: ids.NAME, text: "김하늘" }, { fieldId: ids.PHONE, text: "010-5490-0001" }];
  if (ids.COHORT) answers.push({ fieldId: ids.COHORT, text: "02" });
  if (ids.CONSENT) answers.push({ fieldId: ids.CONSENT, value: { value: true } });
  await api(p, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: "730914", answers });
  const page = await p.newPage();
  await page.goto(`${APP}/participate/${eventId}`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });

  // CDP: 이 페이지의 서비스 워커 등록 id
  const cdp = await p.newCDPSession(page);
  let registrationId = null;
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => {
    for (const r of e.registrations) if (r.scopeURL.endsWith("/participate/") && !r.isDeleted) registrationId = r.registrationId;
  });
  await cdp.send("ServiceWorker.enable");
  for (let i = 0; i < 50 && !registrationId; i++) await page.waitForTimeout(100);
  deliver = async (dev, message) => {
    if (dev === phoneA) await cdp.send("ServiceWorker.deliverPushMessage", { origin: APP, registrationId, data: message });
  };
  mark("참가자 홈", `서비스 워커 등록 ${registrationId} · 권한 ${await page.evaluate(() => Notification.permission)}`);

  // 1. 알림함: 스위치 꺼짐
  await page.getByRole("link", { name: /알림함/ }).click();
  const toggle = page.getByRole("switch", { name: "알림 받기" });
  await toggle.waitFor();
  mark("알림함", `스위치 aria-checked=${await toggle.getAttribute("aria-checked")}`);
  await shot(page, "01-inbox-push-off");

  // 2. 켜기 → 서버에 구독 저장
  await toggle.click();
  await page.waitForFunction(() => document.querySelector('[role="switch"]')?.getAttribute("aria-checked") === "true");
  const rows1 = sql(`SELECT count(*) FROM participant_push_subscriptions WHERE event_id = '${eventId}'`);
  mark("알림 받기 켬", `스위치 aria-checked=true · 서버 구독 ${rows1}개`);
  await shot(page, "02-inbox-push-on");

  // 같은 참가자의 두 번째 기기(푸시 서비스가 410으로 답할 것): API로 저장
  const tablet = await ctx({});
  const pin = await api(tablet, "POST", `/api/v1/public/events/${eventId}/participant-sessions`, { name: "김하늘", phone: "010-5490-0001", pin: "730914" });
  await api(tablet, "PUT", "/api/v1/participant/push-subscription", tabletA.json);
  mark("둘째 기기 구독", `서버 구독 ${sql(`SELECT count(*) FROM participant_push_subscriptions WHERE event_id = '${eventId}'`)}개 (세션 응답 ${pin ? "있음" : "없음"})`);

  // 3. 홈으로 나가 있는 동안 운영자가 중요 공지 발행
  await page.goto(`${APP}/participate/${eventId}`);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const before = Date.now();
  const published = await api(op, "POST", `${ev}/notices`, { title: "김하늘님 생일 축하해요 · 버스는 1시 출발", body: "정문 앞 주차장에 모여 주세요.", important: true, pinned: false, audience: [{ type: "ALL" }], publish: true });
  const noticeId = published.notice.noticeId;
  mark("운영자 공지 발행", `응답까지 ${Date.now() - before}ms`);
  const shown = (await until(async () => { const list = await notifications(page); return list.length > 0 && list; })) ?? [];
  await until(() => received.length >= 2);
  mark("푸시 수신", `발행부터 ${Date.now() - before}ms`);
  for (const r of received) mark(` · 푸시 서비스가 받은 요청 ${r.name}`, r.status === 201 ? `201 · ${r.vapid} · TTL ${r.headers.ttl} · ${r.headers.encoding} · Urgency ${r.headers.urgency} · 복호화 ${r.message}` : `${r.status}(없는 구독으로 답함)`);
  mark("휴대폰에 뜬 알림(getNotifications)", JSON.stringify(shown));
  const leaked = JSON.stringify(shown).includes("김하늘") || JSON.stringify(shown).includes("생일");
  mark("잠금 화면 문구에 이름·공지 제목", leaked ? "있음(실패)" : "없음");
  await page.waitForTimeout(500);
  mark("410 기기 정리", `서버 구독 ${sql(`SELECT count(*) FROM participant_push_subscriptions WHERE event_id = '${eventId}'`)}개 (tablet-a 지워짐: ${sql(`SELECT count(*) FROM participant_push_subscriptions WHERE endpoint = '${tabletA.endpoint}'`) === "0"})`);

  // 4. 알림을 누른 것처럼: 서비스 워커의 notificationclick 처리(진짜 누르기는 DevTools 프로토콜에 없다)
  const sw = p.serviceWorkers().find((w) => w.url().endsWith("/sw.js"));
  const clicked = await sw.evaluate(async () => {
    const [n] = await self.registration.getNotifications();
    const event = new NotificationEvent("notificationclick", { notification: n });
    const waits = [];
    event.waitUntil = (promise) => waits.push(promise);
    self.dispatchEvent(event);
    try { await Promise.all(waits); return "ok"; } catch (error) { return String(error); }
  });
  await page.waitForURL(`**/participate/${eventId}/notices/${noticeId}`, { timeout: 10000 }).catch(() => undefined);
  mark("알림 누르기(notificationclick)", `${clicked} · 열린 주소 ${new URL(page.url()).pathname}`);
  await page.getByRole("heading", { name: /버스는 1시 출발/ }).waitFor({ timeout: 10000 }).catch(() => undefined);
  await shot(page, "03-opened-from-push");

  // 5. 일정 변경 공개(알림 켬) → 일정 푸시
  received.length = 0;
  await api(op, "PATCH", `${ev}/schedule/items/${items[1].item?.itemId ?? items[1].itemId}`, { startTime: "20:00", endTime: "21:30", expectedVersion: items[1].item?.version ?? items[1].version }).catch(async (e) => mark("일정 수정 실패", e.message));
  board = await api(op, "GET", `${ev}/schedule`);
  await api(op, "POST", `${ev}/schedule/publish`, { expectedBoardVersion: board.boardVersion, notify: true });
  const schedule = (await until(async () => { const list = (await notifications(page)).filter((n) => n.tag.startsWith("schedule-")); return list.length > 0 && list; })) ?? [];
  mark("일정 변경 푸시", JSON.stringify(schedule) + ` · 받은 요청 ${received.map((r) => r.name + " " + r.status).join(", ")}`);

  // 6. 브라우저가 알림을 막은 휴대폰: 스위치는 꺼진 채 비활성, 안내 한 줄
  const blocked = await ctx(phone);
  await blocked.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "denied" }));
  const answersB = [{ fieldId: ids.NAME, text: "박차단" }, { fieldId: ids.PHONE, text: "010-5490-0002" }];
  if (ids.COHORT) answersB.push({ fieldId: ids.COHORT, text: "02" });
  if (ids.CONSENT) answersB.push({ fieldId: ids.CONSENT, value: { value: true } });
  await api(blocked, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: "730914", answers: answersB });
  const pageB = await blocked.newPage();
  await pageB.goto(`${APP}/participate/${eventId}/inbox`);
  await pageB.getByText("브라우저 설정에서 이 사이트의 알림을 허용해 주세요.").waitFor({ timeout: 15000 });
  mark("알림을 막은 휴대폰", `스위치 disabled=${await pageB.getByRole("switch", { name: "알림 받기" }).isDisabled()}`);
  await shot(pageB, "04-inbox-push-blocked");

  // 6b. 공유 짧은 주소 /e/{code}(A14)로 들어온 휴대폰: 새로 고침 없이 서비스 워커가 붙고 스위치가 보인다
  const entry = await api(op, "GET", `${ev}/entry`);
  const viaCode = await ctx(phone);
  await viaCode.grantPermissions(["notifications"], { origin: APP });
  const answersC = [{ fieldId: ids.NAME, text: "최주소" }, { fieldId: ids.PHONE, text: "010-5490-0003" }];
  if (ids.COHORT) answersC.push({ fieldId: ids.COHORT, text: "02" });
  if (ids.CONSENT) answersC.push({ fieldId: ids.CONSENT, value: { value: true } });
  await api(viaCode, "POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: "730914", answers: answersC });
  const pageC = await viaCode.newPage();
  await pageC.goto(`${APP}/e/${entry.code}`);
  await pageC.waitForURL(`**/participate/${eventId}**`, { timeout: 15000 });
  await pageC.getByRole("link", { name: /알림함/ }).click();
  const seen = await pageC.getByRole("switch", { name: "알림 받기" }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  const scopeC = await pageC.evaluate(async () => (await navigator.serviceWorker.getRegistration("/participate/"))?.scope ?? null);
  mark("짧은 주소 /e/코드로 들어옴", `주소 ${new URL(pageC.url()).pathname} · 서비스 워커 범위 ${scopeC} · 스위치 ${seen ? "보임" : "안 보임(실패)"}`);

  // 7. 로그아웃 → 서버 구독이 세션과 함께 지워지고 브라우저 구독도 해지
  await page.goto(`${APP}/participate/${eventId}/me`);
  await page.getByRole("button", { name: "로그아웃" }).click();
  await page.waitForTimeout(1000);
  const unsub = await page.evaluate(() => localStorage.getItem("d7.fakeSubscription"));
  mark("로그아웃", `서버의 이 휴대폰 구독 ${sql(`SELECT count(*) FROM participant_push_subscriptions WHERE endpoint = '${phoneA.endpoint}'`)}개 · 브라우저 구독 ${unsub ? "남음(실패)" : "해지됨"}`);

  // 가로 넘침
  const overflow = await pageB.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  mark("390 폭 가로 넘침", overflow ? "있음" : "없음");

  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\n");
  await browser.close();
  server.close();
})().catch((e) => {
  console.error(e);
  fs.writeFileSync(`${OUT}/click-log.txt`, log.join("\n") + "\nERROR " + e.message + "\n");
  process.exit(1);
});
