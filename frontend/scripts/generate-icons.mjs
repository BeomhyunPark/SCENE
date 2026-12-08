// #813: regenerates the tab / home-screen icons from the one SCENE symbol (docs/assets/scene-symbol.svg).
// Dark teal rounded tile + white symbol. Small sizes get a thicker stroke and less margin so 16px stays readable.
// Run from the repo root:  node frontend/scripts/generate-icons.mjs   (needs `playwright` with Chromium)
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = (() => {
  try { return require("playwright"); } catch { return require(`${process.env.PLAYWRIGHT_DIR ?? "/opt/node22/lib/node_modules"}/playwright`); }
})();

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const TILE = "#084652"; // --color-action-primary-bg-pressed, the deep teal of the brand ramp
const SYMBOL = ["M25 84.3V46.0667C25 38.8333 29.1333 34.7 36.3667 32.6333L93.2 13", "M98.3667 41.9333V78.1C98.3667 85.3333 94.2333 89.4667 88.0333 91.5333L33.2667 110.133"];
// Centre of the two strokes' bounding box in symbol units, and its height without stroke width.
const CX = 61.68, CY = 61.57, H = 97.13;

// fill = symbol height / tile height (stroke included). radius = tile corner, 0 = full bleed.
const TIERS = {
  small: { fill: 0.8, stroke: 21, radius: 22 },
  large: { fill: 0.58, stroke: 14, radius: 22 },
  // Full bleed: the OS crops the corners. iOS uses the picture as is, so the symbol is 62% tall.
  // Android maskable keeps the whole symbol inside the centre 80% circle, 58% tall.
  ios: { fill: 0.62, stroke: 14, radius: 0 },
  maskable: { fill: 0.58, stroke: 14, radius: 0 },
};

export function iconSvg(tier, size = 100) {
  const { fill, stroke, radius } = TIERS[tier];
  const k = (100 * fill) / (H + stroke);
  const paths = SYMBOL.map((d) => `<path d="${d}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" rx="${radius}" fill="${TILE}"/><g transform="translate(50 50) scale(${k.toFixed(4)}) translate(${-CX} ${-CY})" fill="none" stroke="#fff" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
}

const ico = (images) => {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head[at] = size; head[at + 1] = size; head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8); head.writeUInt32LE(offset, at + 12); offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
};

const browser = await chromium.launch();
const render = async (svg, size) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`);
  const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  return png;
};

mkdirSync(`${PUBLIC}icons`, { recursive: true });
writeFileSync(`${PUBLIC}favicon.svg`, iconSvg("small").replace(' width="100" height="100"', "") + "\n");
writeFileSync(`${PUBLIC}favicon.ico`, ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await render(iconSvg("small", size), size) })))));
for (const [file, tier, size] of [["icon-192", "large", 192], ["icon-512", "large", 512], ["icon-maskable-512", "maskable", 512], ["apple-touch-icon", "ios", 180]]) {
  writeFileSync(`${PUBLIC}icons/${file}.png`, await render(iconSvg(tier, size), size));
}
await browser.close();
console.log("icons written to", PUBLIC);
