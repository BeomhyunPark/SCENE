// Figma 266:36168 과 구현 캡처를 나란히 놓는다 (#859). Usage: node compare.cjs <dir>
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const dir = path.resolve(process.argv[2] || ".");
const img = (f) => "data:image/png;base64," + fs.readFileSync(path.join(dir, f)).toString("base64");
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:24px;background:#fff;font:14px/1.5 "Noto Sans KR",sans-serif;color:#132125}
h2{font-size:16px;margin:0 0 8px} .row{display:flex;gap:24px;align-items:flex-start;margin-bottom:32px}
.col{flex:1;min-width:0} .col img{width:100%;border:1px solid #dae2e4;display:block}
.box img{width:auto;max-width:100%}
</style>
<div class="row"><div class="col"><h2>Figma 266:36168 (변경 상세 — Before &amp; After)</h2><img src="${img("figma-266-36168.png")}"></div>
<div class="col"><h2>구현: 알림에서 처음 연 신청 상세 (a)</h2><img src="${img("a-first-view.png")}"></div></div>
<div class="row box"><div class="col"><h2>Figma 266:36344 상자 (1x)</h2><img src="${img("figma-266-36344-box.png")}" style="width:504px"></div>
<div class="col"><h2>구현: 바뀐 질문 한 줄 (같은 배율)</h2><img src="${img("a-first-change-row.png")}" id="ours"></div></div>`;
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 2000, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await p.setContent(html);
  await p.evaluate(() => { const o = document.getElementById("ours"); o.style.width = o.naturalWidth / 2 + "px"; });
  await p.screenshot({ path: path.join(dir, "compare-figma-266-36168.png"), fullPage: true });
  await b.close();
})();
