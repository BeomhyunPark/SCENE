// #713: 한 신청을 두 번 고치면 행사 홈 "변경 요청"과 알림 화면이 같은 숫자(1건)를 보이는지 실제로 연다.
// pnpm exec vite(VITE_API_MOCK=1, 5173) 위의 로컬 에뮬(MSW)에서 돌린다. 수정 전/후는 브랜치를 바꿔 두 번 실행한다.
// Usage: node shots.mjs <outDir> <prefix>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PW ?? "playwright");
const [outDir = ".", prefix = "after"] = process.argv.slice(2);
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: "ko-KR" });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto(`${APP}/login`);
await page.getByRole("button", { name: "들어가기" }).click();
await page.waitForTimeout(1500);
// 에뮬 저장소는 페이지 메모리에 있으므로 새로고침 없이 같은 모듈에 신청 1건을 만들고 두 번 고친다.
await page.evaluate(async ({ EVENT, OWNER }) => {
  const { createForm, setAccepting } = await import("/src/mocks/formStore.ts");
  const { setLifecycle } = await import("/src/mocks/operatorStore.ts");
  const { reviseApplication, submitPublicApplication } = await import("/src/mocks/participantStore.ts");
  const form = createForm(EVENT, OWNER, {});
  setLifecycle(EVENT, "ACTIVE", 1);
  setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
  const name = form.fields.find((f) => f.label === "이름");
  const phone = form.fields.find((f) => f.label === "전화");
  const sub = submitPublicApplication(EVENT, form.formId, { answers: [{ fieldId: name.fieldId, text: "김하나" }, { fieldId: phone.fieldId, text: "010-1111-0000" }], pin: "730914" });
  const second = reviseApplication(EVENT, sub.applicationId, { [name.fieldId]: { text: "김하나둘" } });
  reviseApplication(EVENT, second, { [name.fieldId]: { text: "김셋" } });
}, { EVENT, OWNER });
// 새로고침 없이 눌러서 들어간다: 행사 목록 → 행사 홈 → 변경 요청 칸 → 알림 화면
await page.getByRole("link", { name: /Local event/ }).first().click();
const stats = page.getByRole("region", { name: "운영 요약" });
const card = stats.getByRole("link", { name: /^변경 요청/ });
await card.waitFor({ timeout: 8000 });
await page.waitForFunction(() => /변경 요청\s*\n?.*건/.test(document.body.innerText), null, { timeout: 8000 });
const homeText = (await card.innerText()).replace(/\s+/g, " ");
await page.screenshot({ path: `${outDir}/${prefix}-1-home.png` });
await card.click();
await page.getByRole("list", { name: "알림 목록" }).waitFor({ timeout: 8000 });
const lines = await page.getByRole("list", { name: "알림 목록" }).getByRole("listitem").count();
const lead = (await page.locator(".event-notifications__lead").innerText()).trim();
await page.screenshot({ path: `${outDir}/${prefix}-2-notifications.png` });
console.log(JSON.stringify({ prefix, homeText, lines, lead, url: page.url() }));
await browser.close();
