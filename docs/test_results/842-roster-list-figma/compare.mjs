// Figma 레퍼런스와 구현 캡처를 나란히 놓은 비교 이미지 (#842). Usage: node compare.mjs (이 폴더에서)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const uri = (f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`;
const tableWidth = readFileSync("2-list-table-1440.png").readUInt32BE(16) / 2; // 2x capture → CSS px
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2400, height: 800 }, deviceScaleFactor: 1 });
const crop = (src, x, y, w, h) => `<div class="crop" style="width:${w}px;height:${h}px"><img src="${src}" style="left:${-x}px;top:${-y}px"></div>`;
async function shot(html, out) {
  await page.setContent(`<style>body{margin:0;padding:24px;font:600 20px sans-serif;background:#fff;display:flex;flex-direction:column;gap:12px}
  .pair{display:flex;gap:24px;align-items:flex-start}.col{display:flex;flex-direction:column;gap:8px}
  .crop{position:relative;overflow:hidden;border:1px solid #ccc}.crop img{position:absolute}</style>${html}`);
  await page.waitForLoadState("load");
  await page.locator("body").screenshot({ path: out });
}
// Full screen: Figma A (1x) vs implementation (2x → shown at 1x width 1440).
await shot(`<div class="pair">
  <div class="col">Figma A · Venture Contacts List (20:3612)<img src="${uri("figma-a-venture-contacts.png")}" width="1100"></div>
  <div class="col">구현 · 목록 보기 1440px<img src="${uri("1-list-1440.png")}" width="1100"></div></div>`, "compare-full.png");
// Table rhythm: Figma A table area vs implementation table, both at 1x CSS size.
await shot(`<div class="col">Figma A 표 (머리행 · 줄 상자 · 12px 간격 · 칸 10/12px)
  ${crop(uri("figma-a-venture-contacts.png"), 280, 226, 1160, 380)}</div>
  <div class="col">구현 표 (같은 배율)<div class="crop" style="width:1160px;height:380px"><img src="${uri("2-list-table-1440.png")}" style="left:0;top:0;width:${tableWidth}px"></div></div>`, "compare-table.png");
// SCENE DS parts: Figma B specimen vs implementation status/tag/header.
await shot(`<div class="pair">
  <div class="col">Figma B · SCENE DS 참가 현황 표본 (27:315)<img src="${uri("figma-b-scene-ds-roster.png")}" width="1100"></div>
  <div class="col">구현 · Status / Tag / 머리 12px Medium<div class="crop" style="width:1160px;height:300px"><img src="${uri("4b-list-table-sorted.png")}" style="left:0;top:0;width:${tableWidth}px"></div></div></div>`, "compare-ds.png");
await browser.close();
