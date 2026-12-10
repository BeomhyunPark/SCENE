// 참가현황 표 셀 범위 선택(#843): 드래그·Shift+클릭·Shift+화살표로 사각형 범위를 고르고, 글자 하이라이트가
// 생기지 않는지, Ctrl+C가 탭 구분 텍스트를 넣는지, 편집 칸 안에서는 글자 선택이 되는지 1440에서 찍는다.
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
const grid = page.getByRole("grid", { name: "신청자 명단" });
await grid.waitFor();
await page.waitForTimeout(600);
const cell = (r, c) => page.locator(`tbody [data-r="${r}"][data-c="${c}"]`);
const center = async (r, c) => { const b = await cell(r, c).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const shoot = async (name) => {
  const box = await page.locator(".sheet-scroll").boundingBox();
  await page.screenshot({ path: `${outDir}/${name}.png`, clip: { x: box.x, y: Math.max(0, box.y - 90), width: Math.min(box.width, 1100), height: 460 } });
};
const selected = () => page.locator("tbody td.is-selected").count();
const textSelection = () => page.evaluate(() => String(window.getSelection()));

// 1. 마우스 드래그: (0,1) → (3,3)
let a = await center(1, 1), b = await center(4, 3);
await page.mouse.move(a.x, a.y);
await page.mouse.down();
await page.mouse.move(b.x, b.y, { steps: 8 });
await page.mouse.up();
check(`드래그로 4행×3열 선택: ${await selected()}칸`, (await selected()) === 12);
check(`글자 하이라이트 없음: "${await textSelection()}"`, (await textSelection()) === "");
await shoot("1-drag-range");

// 2. Ctrl+C → 탭 구분 4줄
await page.keyboard.press("Control+c");
await page.waitForTimeout(200);
const clip = await page.evaluate(() => navigator.clipboard.readText());
const lines = clip.split("\n");
check(`복사: ${lines.length}줄, 줄마다 ${lines[0].split("\t").length}칸`, lines.length === 4 && lines.every((l) => l.split("\t").length === 3));
writeFileSync(`${outDir}/2-copied.tsv`, clip + "\n");

// 3. 클릭 후 Shift+클릭
await cell(2, 1).click();
await cell(5, 3).click({ modifiers: ["Shift"] });
check(`Shift+클릭으로 4행×3열: ${await selected()}칸`, (await selected()) === 12);
check(`Shift+클릭 뒤 글자 하이라이트 없음`, (await textSelection()) === "");

// 4. Shift+화살표
await cell(1, 1).click();
await page.keyboard.press("Shift+ArrowDown");
await page.keyboard.press("Shift+ArrowDown");
await page.keyboard.press("Shift+ArrowRight");
check(`Shift+화살표로 3행×2열: ${await selected()}칸`, (await selected()) === 6);
await shoot("3-shift-arrow");

// 5. 단일 클릭은 범위를 지우고 한 칸만
await cell(6, 2).click();
check(`단일 클릭: 범위 해제(${await selected()})`, (await selected()) === 0);

// 6. 편집 중 칸 안에서는 글자 선택이 된다 (운영 메모처럼 쓸 수 있는 칸을 찾는다)
await page.getByRole("button", { name: "+ 열" }).click();
await page.waitForTimeout(400);
const heads = await page.locator("thead .roster__label").allInnerTexts();
const c = heads.indexOf("새 열");
await cell(0, c).click();
await page.keyboard.press("Enter");
const editor = page.locator(".sheet-editor");
await editor.waitFor();
await editor.fill("드래그로 고를 수 있는 글자");
const eb = await editor.boundingBox();
await page.mouse.move(eb.x + 4, eb.y + eb.height / 2);
await page.mouse.down();
await page.mouse.move(eb.x + eb.width - 4, eb.y + eb.height / 2, { steps: 6 });
await page.mouse.up();
const picked = await editor.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
check(`편집 칸 안 글자 선택: "${picked}"`, picked.length > 0);
const ed = await cell(0, c).boundingBox();
await page.screenshot({ path: `${outDir}/4-editor-text-select.png`, clip: { x: Math.max(0, ed.x - 500), y: ed.y - 140, width: Math.min(ed.width + 540, 1440 - Math.max(0, ed.x - 500)), height: 320 } });

console.log(log.join("\n"));
writeFileSync(`${outDir}/result.txt`, log.join("\n") + "\n");
await browser.close();
