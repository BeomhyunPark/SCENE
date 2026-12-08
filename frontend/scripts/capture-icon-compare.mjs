// Before/after of the home-screen icons under the OS masks (iOS rounded square, Android circle / rounded square / squircle).
// Usage from the repo root: node frontend/scripts/capture-icon-compare.mjs <before-dir>   (before-dir holds the old apple-touch-icon.png and icon-maskable-512.png)
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = (() => { try { return require("playwright"); } catch { return require(`${process.env.PLAYWRIGHT_DIR ?? "/opt/node22/lib/node_modules"}/playwright`); } })();
const root = fileURLToPath(new URL("../../", import.meta.url));
const before = process.argv[2];
const out = `${root}docs/test_results/830-icon-size/`;
mkdirSync(out, { recursive: true });
const uri = (f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`;
const cur = `${root}frontend/public/icons/`;
const tile = (src, radius, label, size = 160) => `<div class=c><div style="width:${size}px;height:${size}px;overflow:hidden;border-radius:${radius};background:#eee"><img width=${size} height=${size} src="${src}"></div><small>${label}</small></div>`;
const rows = [
  ["iOS 홈 화면 (둥근 사각형 22%)", "apple-touch-icon.png", "22%", 180],
  ["안드로이드 maskable (원 / 둥근 사각형 / 물방울)", "icon-maskable-512.png", null, 512],
];
const html = `<style>body{margin:0;padding:24px;font:14px/1.4 "Noto Sans KR",sans-serif;color:#132125;background:#fff}h3{margin:20px 0 8px}.row{display:flex;gap:28px;margin-bottom:12px}.c{display:grid;gap:6px;justify-items:start}small{color:#5b6b6f}</style>
<h3 style="margin-top:0">SCENE 홈 화면 아이콘 전/후 (OS 마스크를 씌운 모습)</h3>
<h3>iOS · apple-touch-icon (로고 가로 39→49%, 세로 50→61%)</h3>
<div class=row>${tile(uri(`${before}/apple-touch-icon.png`), "22%", "전")}${tile(uri(`${cur}apple-touch-icon.png`), "22%", "후")}</div>
<h3>안드로이드 · icon-maskable-512 (로고 가로 39→45%, 세로 50→58%)</h3>
<div class=row>${[["전", before], ["후", cur]].map(([l, d]) => ["50%", "22%", "50% 50% 50% 8%"].map((r, i) => tile(uri(`${d}/icon-maskable-512.png`), r, `${l} · ${["원", "둥근 사각형", "물방울"][i]}`, 128)).join("")).join("<span style='width:20px'></span>")}</div>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 2 });
await page.setContent(html);
writeFileSync(`${out}icon-size-before-after.png`, await page.screenshot());
await browser.close();
