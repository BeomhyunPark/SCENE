// Screenshots for #556 (목록 끝 "더 보기") against Vite with VITE_API_MOCK=1. The mock stores live in
// the page, so 35 published notices and one participant are seeded in-page and the app is moved with
// in-app navigation. "불러오는 중" is held by pausing the next-page request (`before=`) in a fetch
// wrapper until the shot is taken.
// Usage: node shots.mjs <appUrl> <outDir> <prefix>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";

const browser = await chromium.launch();
const sizes = {
  desktop: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

async function open(size) {
  const ctx = await browser.newContext({ ...sizes[size], locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  await ctx.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.__hold = false;
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (window.__hold && url.includes("before=")) {
        await new Promise((resolve) => { window.__release = resolve; });
      }
      return original(input, init);
    };
  });
  const page = await ctx.newPage();
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  await page.evaluate(
    async ({ EVENT, OWNER }) => {
      const { operator, forms, participants } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      const H = { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" };
      await fetch("/api/v1/operator/auth/login", { method: "POST", headers: H, body: JSON.stringify({ userId: OWNER }) });
      const titles = ["버스 출발 시간 안내", "준비물 안내", "숙소 배정 안내", "식사 시간 변경", "조별 모임 장소"];
      for (let i = 1; i <= 35; i += 1) {
        const res = await fetch(`/api/v1/operator/events/${EVENT}/notices`, {
          method: "POST",
          headers: H,
          body: JSON.stringify({
            title: `${titles[i % titles.length]} ${i}`,
            body: "자세한 내용은 공지를 열어 확인해 주세요.",
            audience: [{ type: "ALL" }],
            publish: true,
          }),
        });
        if (!res.ok) throw new Error(`notice ${i}: ${res.status} ${await res.text()}`);
      }
      const form = forms.createForm(EVENT, OWNER, {});
      forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME" ? [{ fieldId: field.fieldId, text: "김가람" }] : field.systemKey === "PHONE" ? [{ fieldId: field.fieldId, text: "010-2222-3300" }] : [],
      );
      participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
    },
    { EVENT, OWNER },
  );
  return { ctx, page };
}

async function go(page, path) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function shootMore(page, name) {
  const more = page.getByRole("button", { name: /더 보기|불러오는 중/ });
  await more.waitFor();
  await more.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 400));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}-default.png` });
  await page.evaluate(() => { window.__hold = true; });
  await more.click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/${prefix}-${name}-loading.png` });
  await page.evaluate(() => { window.__hold = false; window.__release?.(); });
  await page.waitForTimeout(500);
  console.log(`${name}: more after load = ${await page.getByRole("button", { name: /더 보기|불러오는 중/ }).count()}`);
}

{
  const { ctx, page } = await open("desktop");
  await go(page, `/events/${EVENT}/notices`);
  const enter = page.getByRole("button", { name: "들어가기" });
  await Promise.race([page.getByText("버스 출발 시간 안내 35").waitFor(), enter.waitFor()]);
  if (await enter.count()) await enter.click();
  await page.getByText("버스 출발 시간 안내 35").first().waitFor({ timeout: 8000 });
  await shootMore(page, "operator-notices-desktop");
  await ctx.close();
}
{
  const { ctx, page } = await open("phone");
  await go(page, `/participate/${EVENT}/notices`);
  await page.getByText("버스 출발 시간 안내 35").first().waitFor({ timeout: 10000 });
  await shootMore(page, "participant-notices-phone");
  await ctx.close();
}
await browser.close();
