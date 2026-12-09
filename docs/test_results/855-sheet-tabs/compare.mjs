// Figma Tabs(52:21)와 구현한 하단 탭 줄을 같은 CSS 크기로 나란히 놓은 비교 이미지를 만든다.
// Usage: frontend 폴더에서 node ../docs/test_results/855-sheet-tabs/compare.mjs (shots.mjs 실행 뒤)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const img = (f) => `data:image/png;base64,${readFileSync(new URL(f, import.meta.url)).toString("base64")}`;
const html = `<html><body style="margin:0;padding:24px;font:14px 'Noto Sans KR',sans-serif;background:#fff;color:#132125">
<h3 style="margin:0 0 8px">Figma — SCENE Design System · 30. COMPONENTS — NAVIGATION · Tabs (52:21)</h3>
<p style="margin:0 0 8px;color:#4a5b5f">40px 높이 · 14px Medium · 항목 간격 20px · 선택 탭 2px 밑줄. 시트 하단 탭 패턴은 Figma에 없어 이 컴포넌트를 따름.</p>
<img src="${img("figma-tabs-52-21.png")}" style="width:292px;border:1px dashed #dae2e4">
<h3 style="margin:24px 0 8px">구현 — 참가현황 하단 탭 줄 (1440px · deviceScaleFactor 2 캡처, 같은 CSS 크기로 표시)</h3>
<img id="impl" src="${img("3-tab-bar-free-active.png")}" style="border:1px dashed #dae2e4">
</body></html>`;
const browser = await chromium.launch();
const page = await (await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 820, height: 300 } })).newPage();
await page.setContent(html);
await page.$eval("#impl", (el) => {
  el.style.width = el.naturalWidth / 2 + "px";
});
await page.screenshot({ path: new URL("7-figma-compare.png", import.meta.url).pathname, fullPage: true });
await browser.close();
