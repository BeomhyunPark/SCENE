// 식수 현황 캡처 (#964, DEC-113 §7). 실제 로컬 서버. 사용: node meals.mjs <out.png>
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const APP = "http://127.0.0.1:5173", EVENT = "00000000-0000-4000-8000-000000000020";
const out = process.argv[2];
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const p = await ctx.newPage();
await p.goto(`${APP}/login`);
await p.evaluate(async () => fetch("/api/v1/operator/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: JSON.stringify({ userId: "00000000-0000-4000-8000-000000000001" }) }));
const counts = await p.evaluate(async (E) => (await fetch(`/api/v1/operator/events/${E}/meal-counts`)).json(), EVENT);
console.log(JSON.stringify(counts.days.map((d) => d.slots.map((s) => `${d.day}${s.label} p${s.planned} a${s.arrived} c${s.coming} m${s.missing}`))));
await p.goto(`${APP}/events/${EVENT}/meals`);
await p.waitForTimeout(2000);
await p.screenshot({ path: out, fullPage: true });
await b.close();
