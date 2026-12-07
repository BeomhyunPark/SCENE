// #703 현장 운영 오른쪽 "선택한 참가자"에 방 줄. VITE_API_MOCK=1 pnpm dev 위에서 실행: node shots.mjs .
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const outDir = process.argv[2] ?? ".";
const APP = "http://localhost:5173";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await context.newPage();
await page.goto(`${APP}/login`);
await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker?.controller != null, null, { timeout: 20000 });
const EVENT = await page.evaluate(async () => {
  const seed = await import("/src/mocks/fixtures/seed.ts");
  const checks = await import("/src/mocks/checkInStore.ts");
  const rooms = await import("/src/mocks/deskRooms.ts");
  const op = await import("/src/mocks/operatorStore.ts");
  const E = seed.localEvent.eventId;
  op.setLifecycle(E, "ACTIVE", 2);
  const id = (n) => checks.seededParticipants().find((p) => p.name === n).participantId;
  rooms.publishDeskRooms(E, { [id("김하늘")]: { roomId: "r301", name: "301호", locationNote: "본관 3층" } });
  rooms.setDeskLodging(E, { [id("박서준")]: "NOT_LODGING" });
  const res = await fetch("/api/v1/operator/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
    body: JSON.stringify({ userId: seed.localUsers[2].userId }), credentials: "include",
  });
  if (!res.ok) throw new Error(`login ${res.status}`);
  return E;
});
// Mock stores live in the page, so move with in-app navigation, not a reload.
await page.evaluate((path) => { history.pushState({}, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/field`);
for (const [name, file] of [["94 김하늘", "after-room-1440.png"], ["96 박서준", "after-no-lodging-1440.png"], ["97 이수아", "after-no-room-1440.png"]]) {
  await page.locator(".event-field__name", { hasText: name }).first().click();
  await page.waitForSelector(`.event-field__detail-name:has-text("${name}")`);
  console.log(name, "|", (await page.locator(".event-field__detail-fields").innerText()).replace(/\n/g, " / "));
  await page.screenshot({ path: `${outDir}/${file}` });
}
await browser.close();
