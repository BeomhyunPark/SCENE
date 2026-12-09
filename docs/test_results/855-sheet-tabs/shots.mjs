// 참가현황 자유 시트 탭(#855): 하단 탭 줄, 탭 추가·이름 바꾸기·메뉴, 다른 탭 참조 수식(참가자!A:A,
// '차량 배정'!B2), 없는 탭 #REF!, 탭 삭제 확인을 1440px·deviceScaleFactor 2로 찍는다.
// VITE_API_MOCK=1 pnpm dev 위에서 돌린다(목업 서버). Usage: node shots.mjs [outDir]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [outDir = "."] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const APP = "http://localhost:5173";
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const log = [];
const check = (label, ok) => { log.push(`${ok ? "OK  " : "FAIL"} ${label}`); if (!ok) process.exitCode = 1; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await ctx.newPage();
await page.goto(`${APP}/login`);
await page.waitForFunction(() => window.sceneMock?.demo && navigator.serviceWorker?.controller, null, { timeout: 20000 });
await page.evaluate(async ({ OWNER }) => {
  window.sceneMock.demo.seedDemoRoster(30);
  await fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "content-type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: OWNER }) });
}, { OWNER });
await page.evaluate((url) => { history.pushState({}, "", url); dispatchEvent(new PopStateEvent("popstate")); }, `/events/${EVENT}/participants`);
await page.getByRole("grid", { name: "신청자 명단" }).waitFor();
await page.waitForTimeout(600);
const bar = page.getByRole("tablist", { name: "시트" });
const cell = (r, c) => page.locator(`tbody [data-r="${r}"][data-c="${c}"]`);
async function type(r, c, text) {
  await cell(r, c).click();
  await page.keyboard.press("Enter");
  await page.locator(".sheet-editor textarea, .sheet-editor input, tbody textarea").first().fill(text);
  await page.keyboard.press("Enter");
}
const full = (name) => page.screenshot({ path: `${outDir}/${name}.png` });
const tabBar = async (name) => {
  const box = await page.locator(".sheet-tabs").boundingBox();
  await page.screenshot({ path: `${outDir}/${name}.png`, clip: { x: box.x, y: box.y - 8, width: Math.min(box.width, 720), height: box.height + 16 } });
};

// 1. 참가자 탭: 화면 아래 탭 줄
check(`탭 줄 첫 탭 '참가자' 선택됨`, (await bar.getByRole("tab", { name: "참가자" }).getAttribute("aria-selected")) === "true");
await page.locator(".sheet-tabs").scrollIntoViewIfNeeded();
await full("1-roster-with-tab-bar");

// 2. + 로 탭 추가 → 빈 시트, 이름 바꾸기
await page.getByRole("button", { name: "시트 추가" }).click();
await page.getByRole("grid", { name: "시트1" }).waitFor();
await bar.getByRole("tab", { name: "시트1" }).dblclick();
await bar.getByRole("textbox", { name: "탭 이름" }).fill("차량 배정");
await page.keyboard.press("Enter");
await page.getByRole("grid", { name: "차량 배정" }).waitFor();
check(`탭 이름 바꾸기: 차량 배정`, (await bar.getByRole("tab", { name: "차량 배정" }).count()) === 1);

// 3. 셀 입력과 다른 탭 참조 수식
await type(0, 0, "차량");
await type(0, 1, "인원");
await type(1, 0, "1호차");
await type(1, 1, "12");
await type(2, 0, "2호차");
await type(2, 1, "9");
await type(3, 0, "참가자 수");
await type(3, 1, "=COUNTA(참가자!A:A)");
await type(4, 0, "남은 자리");
await type(4, 1, "=SUM(B2:B3)-B4");
await type(5, 0, "없는 탭");
await type(5, 1, "=SUM(없는탭!A:A)");
await page.waitForTimeout(500);
const shown = async (r, c) => (await cell(r, c).innerText()).trim();
check(`=COUNTA(참가자!A:A) → ${await shown(3, 1)}`, (await shown(3, 1)) === "30");
check(`=SUM(B2:B3)-B4 → ${await shown(4, 1)}`, (await shown(4, 1)) === "-9");
check(`없는 탭 → ${await shown(5, 1)}`, (await shown(5, 1)) === "#REF!");
await cell(3, 1).click();
check(`수식 입력줄에 참가자!A:A`, (await page.getByRole("textbox", { name: "수식 입력줄" }).inputValue()) === "=COUNTA(참가자!A:A)");
await full("2-free-tab-formulas");

// 3-1. 자유 탭에서도 셀 범위 드래그 선택·복사 (#843·#849)
const center = async (r, c) => { const b = await cell(r, c).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
let from = await center(1, 0), to = await center(3, 1);
await page.mouse.move(from.x, from.y);
await page.mouse.down();
await page.mouse.move(to.x, to.y, { steps: 8 });
await page.mouse.up();
const picked = await page.locator("tbody td.is-selected").count();
check(`자유 탭 드래그로 3행×2열 선택: ${picked}칸`, picked === 6);
check(`드래그 뒤 글자 하이라이트 없음`, (await page.evaluate(() => String(window.getSelection()))) === "");
await page.keyboard.press("Control+c");
await page.waitForTimeout(200);
const clip = await page.evaluate(() => navigator.clipboard.readText());
check(`복사: ${JSON.stringify(clip)}`, clip === "1호차\t12\n2호차\t9\n참가자 수\t30");
await full("2b-free-tab-range");
await cell(6, 0).click();
await tabBar("3-tab-bar-free-active");

// 4. 탭 메뉴(이름 바꾸기·옮기기·삭제)
await page.getByRole("button", { name: "시트 추가" }).click();
await page.getByRole("grid", { name: "시트2" }).waitFor();
await bar.getByRole("tab", { name: "차량 배정" }).click();
await page.getByRole("button", { name: "차량 배정 탭 메뉴" }).click();
await page.getByRole("menu", { name: "차량 배정 탭 메뉴" }).waitFor();
await full("4-tab-menu");

// 5. 참가자 탭에서 자유 탭 참조: 운영 행에 '차량 배정'!B2
await page.keyboard.press("Escape");
await page.mouse.click(5, 5);
await bar.getByRole("tab", { name: "참가자" }).click();
await page.getByRole("grid", { name: "신청자 명단" }).waitFor();
await page.getByRole("button", { name: "+ 행" }).click();
await page.waitForTimeout(400);
await page.getByRole("textbox", { name: "칸 주소" }).fill("B31");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
await type(30, 1, "='차량 배정'!B2+'차량 배정'!B3");
await page.waitForTimeout(400);
check(`참가자 탭에서 '차량 배정'!B2+B3 → ${await shown(30, 1)}`, (await shown(30, 1)) === "21");

// 6. 삭제 확인 → 참조 수식은 #REF!
await bar.getByRole("tab", { name: "차량 배정" }).click();
await page.getByRole("button", { name: "차량 배정 탭 메뉴" }).click();
await page.getByRole("menuitem", { name: "삭제" }).click();
await page.getByRole("dialog").waitFor();
await full("5-delete-confirm");
await page.getByRole("dialog").getByRole("button", { name: "삭제" }).click();
await page.getByRole("grid", { name: "신청자 명단" }).waitFor();
await page.getByRole("textbox", { name: "칸 주소" }).fill("B31");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
await full("6-ref-after-delete");
check(`탭 삭제 뒤 참조 수식 → ${await shown(30, 1)}`, (await shown(30, 1)) === "#REF!");

writeFileSync(`${outDir}/result.txt`, log.join("\n") + "\n");
console.log(log.join("\n"));
await browser.close();
