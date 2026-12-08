// #813: captures the real icon files at real sizes + 8x, and 16px on a white / dark browser tab.
// Run after generate-icons.mjs, from the repo root:  node frontend/scripts/capture-icon-previews.mjs
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require(`${process.env.PLAYWRIGHT_DIR ?? "/opt/node22/lib/node_modules"}/playwright`); }
})();
const root = fileURLToPath(new URL("../../", import.meta.url));
const out = `${root}docs/test_results/813-favicon/`;
mkdirSync(out, { recursive: true });
const pub = pathToFileURL(`${root}frontend/public/`).href;

// Each .ico frame is a PNG; pull them out so the 16/32/48 pixels are shown exactly, not the frame the browser would pick.
const icoBytes = readFileSync(`${root}frontend/public/favicon.ico`);
const frame = {};
for (let i = 0; i < icoBytes.readUInt16LE(4); i++) {
  const at = 6 + 16 * i;
  frame[icoBytes[at]] = `data:image/png;base64,${icoBytes.subarray(icoBytes.readUInt32LE(at + 12), icoBytes.readUInt32LE(at + 12) + icoBytes.readUInt32LE(at + 8)).toString("base64")}`;
}
const base = `body{margin:0;padding:24px;font:14px/1.4 "Noto Sans KR",sans-serif;color:#132125;background:#fff}
img.px{image-rendering:pixelated}.row{display:flex;gap:28px;align-items:flex-end;margin:16px 0 28px}.c{display:grid;gap:6px;justify-items:start}small{color:#5b6b6f}`;
const sizes = [[16, "favicon.ico → 16"], [32, "favicon.ico → 32"], [48, "favicon.ico → 48"], [180, "apple-touch-icon 180"], [192, "icon-192"]];
// ICO frames are shown through the .ico itself in a 16/32/48 <img>, so the browser picks the frame it would use.
const src = (s) => (s <= 48 ? frame[s] : s === 180 ? `${pub}icons/apple-touch-icon.png` : `${pub}icons/icon-192.png`);
const sheet = `<style>${base}</style><h3 style="margin:0">SCENE icons (#813): real size / 8× enlarged</h3>
<div class=row>${sizes.map(([s, l]) => `<div class=c><img class=px width=${s} height=${s} src="${src(s)}"><small>${l}</small></div>`).join("")}</div>
<div class=row style="align-items:flex-start">${[16, 32, 48].map((s) => `<div class=c><img class=px width=${s * 8} height=${s * 8} src="${src(s)}"><small>${s}px × 8</small></div>`).join("")}</div>
<div class=row>${["icons/icon-512.png", "icons/icon-maskable-512.png", "favicon.svg"].map((f) => `<div class=c><img width=128 height=128 src="${pub}${f}"><small>${f}</small></div>`).join("")}
<div class=c><div style="width:128px;height:128px;border-radius:50%;overflow:hidden;background:#084652"><img width=128 height=128 src="${pub}icons/icon-maskable-512.png"></div><small>maskable, circle mask</small></div></div>`;
const tab = (dark) => `<style>${base}body{padding:0;background:${dark ? "#202124" : "#dee1e6"}}
.bar{display:flex;gap:6px;padding:8px 8px 0}.tab{display:flex;align-items:center;gap:8px;width:220px;height:34px;padding:0 12px;border-radius:8px 8px 0 0;background:${dark ? "#35363a" : "#fff"};color:${dark ? "#e8eaed" : "#202124"};font-size:12px}
.tab.off{background:transparent}.tab img{width:16px;height:16px}.page{height:20px;background:${dark ? "#35363a" : "#fff"}}
.z{padding:16px;background:${dark ? "#35363a" : "#fff"};color:${dark ? "#e8eaed" : "#202124"};font-size:12px;display:flex;gap:12px;align-items:center}</style>
<div class=bar><div class=tab><img src="${frame[16]}">SCENE</div><div class="tab off">새 탭</div></div><div class=page></div>
<div class=z><span>16px 8×:</span><span style="background:${dark ? "#35363a" : "#fff"};display:inline-block"><img class=px width=128 height=128 src="${frame[16]}"></span></div>`;

const browser = await chromium.launch();
const shot = async (html, name, width, height) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const file = `${out}.tmp-${name}.html`;
  writeFileSync(file, html);
  await page.goto(pathToFileURL(file).href);
  writeFileSync(`${out}${name}`, await page.screenshot());
  await page.close();
  rmSync(file);
};
await shot(sheet, "icon-sizes.png", 900, 1000);
await shot(tab(false), "tab-16px-white.png", 360, 230);
await shot(tab(true), "tab-16px-dark.png", 360, 230);
await browser.close();
