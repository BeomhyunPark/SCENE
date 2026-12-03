// 화면만 옮기는 버튼을 링크로 바꾼 전/후 캡처 (#559). VITE_API_MOCK=1 pnpm dev 위에서 실행.
// node shots.mjs <app> <outDir> <prefix>   예: node shots.mjs http://localhost:5173 . after
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP = "http://localhost:5173", outDir = ".", prefix = "shot"] = process.argv.slice(2);
const OWNER = "00000000-0000-4000-8000-000000000001";
const MEMBER = "00000000-0000-4000-8000-000000000005";
const SPACE = "00000000-0000-4000-8000-000000000010";
const EVENT = "00000000-0000-4000-8000-000000000020";
const browser = await chromium.launch();

async function shoot(name, { user, path, ready, viewport = { width: 1280, height: 800 }, mobile = false, before }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await context.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await context.newPage();
  await page.goto(`${APP}/login`);
  await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker?.controller != null, null, { timeout: 20000 });
  await page.evaluate(async (userId) => {
    const res = await fetch("/api/v1/operator/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
      body: JSON.stringify({ userId }), credentials: "include",
    });
    if (!res.ok) throw new Error(`login ${res.status}`);
  }, user);
  if (before) await page.evaluate(before);
  // 목업 세션은 페이지 안에만 있어서 다시 불러오지 않고 주소만 바꾼다.
  await page.evaluate((href) => { history.pushState({}, "", href); dispatchEvent(new PopStateEvent("popstate")); }, path);
  await page.getByText(ready).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}.png` });
  await context.close();
}

const phone = { viewport: { width: 390, height: 844 }, mobile: true };
const shots = [
  ["task-missing-1280", { user: OWNER, path: `/events/${EVENT}/tasks/00000000-0000-4000-8000-00000000ffff`, ready: "업무를 찾을 수 없어요." }],
  ["task-missing-390", { user: OWNER, path: `/events/${EVENT}/tasks/00000000-0000-4000-8000-00000000ffff`, ready: "업무를 찾을 수 없어요.", ...phone }],
  ["create-member-1280", { user: MEMBER, path: "/events/new", ready: "행사는 조직 관리자가 만들어요." }],
  // 목업에 나가기 미리보기가 없어서, 마지막 Owner로 막힌 답을 이 페이지에서만 붙인다.
  ["space-leave-1280", { user: OWNER, path: `/spaces/${SPACE}/leave`, ready: "마지막 Owner예요", before: async () => {
    const { worker } = await import("/src/mocks/browser.ts");
    const { http, HttpResponse } = await import("/node_modules/.vite/deps/msw.js");
    worker.use(http.get("/api/v1/operator/spaces/:spaceId/me/leave-preview", () =>
      HttpResponse.json({ spaceId: "00000000-0000-4000-8000-000000000010", leaveBlocked: true, blockReason: "LAST_OWNER", events: [] })));
  } }],
  ["invite-unusable-1280", { user: OWNER, path: "/operator/invitations", ready: "사용할 수 없는 링크예요", before: () => localStorage.setItem("scene.invitation", "broken") }],
  ["invite-unusable-390", { user: OWNER, path: "/operator/invitations", ready: "사용할 수 없는 링크예요", before: () => localStorage.setItem("scene.invitation", "broken"), ...phone }],
  ["event-home-1280", { user: OWNER, path: `/events/${EVENT}`, ready: "행사 설정" }],
  ["event-list-1280", { user: OWNER, path: "/events", ready: "Local event" }],
  ["tasks-list-1280", { user: OWNER, path: `/events/${EVENT}/tasks?view=list`, ready: "안내문 출력" }],
  ["participation-empty-1280", { user: OWNER, path: `/events/${EVENT}/participants`, ready: "참가자를 받는 방법" }],
];
for (const [name, opts] of shots) {
  try {
    await shoot(name, opts);
    console.log("ok", name);
  } catch (error) {
    console.log("FAIL", name, error.message.split("\n")[0]);
  }
}
await browser.close();
