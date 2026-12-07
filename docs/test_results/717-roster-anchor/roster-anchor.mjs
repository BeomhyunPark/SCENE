// #717 홈 숙소 카드 "전체 방 배정표" 링크 → 제목이 머리줄(56px) 아래에 보이는지. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node roster-anchor.mjs <appUrl> <outDir> <label>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, label] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await ctx.newPage();
await page.goto(`${APP}/login`);
await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
await page.evaluate(({ EVENT, OWNER }) => {
  const { forms, participants, operator, rooms } = window.sceneMock;
  operator.setLifecycle(EVENT, "ACTIVE", 2);
  const form = forms.createForm(EVENT, OWNER, {});
  forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  const answers = form.fields.flatMap((f) => f.systemKey === "NAME" ? [{ fieldId: f.fieldId, text: "김가람" }] : f.systemKey === "PHONE" ? [{ fieldId: f.fieldId, text: "010-2222-3300" }] : []);
  participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
  const list = Array.from({ length: 11 }, (_, i) => ({ roomId: `r${i}`, name: `${301 + i}호`, locationNote: "본관", members: i === 0 ? [{ participantId: "x", name: "김가람", cohort: "92", gender: null }] : [] }));
  rooms.publishParticipantRooms(EVENT, list);
  rooms.setRoomRosterScope(EVENT, "ALL");
}, { EVENT, OWNER });
await page.evaluate(() => { history.pushState({}, "", `/participate/${location.pathname.split("/")[2] ?? ""}`); });
await page.evaluate((EVENT) => { history.pushState({}, "", `/participate/${EVENT}`); dispatchEvent(new PopStateEvent("popstate")); }, EVENT);
const link = page.getByRole("link", { name: "전체 방 배정표" });
await link.waitFor({ timeout: 15000 });
await link.click();
const title = page.locator("#room-roster-title");
await title.waitFor();
await page.waitForTimeout(1200);
const m = await page.evaluate(() => ({ titleTop: document.getElementById("room-roster-title").getBoundingClientRect().top, headerBottom: document.querySelector("header")?.getBoundingClientRect().bottom, scrollY }));
console.log(label, JSON.stringify(m));
await page.screenshot({ path: `${outDir}/${label}.png` });
await browser.close();
