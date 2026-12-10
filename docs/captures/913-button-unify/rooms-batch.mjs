// 숙소 "조 단위로 넣기"(조 기준/조/방/넣기) 구역만 잘라 찍는다 (#913). 조 편성을 공개하고 방 4개를 만든 뒤 찍는다.
// 사용: node rooms-batch.mjs <outDir>   (http://localhost:5173, VITE_API_MOCK=1)
import { createRequire } from "node:module";
const pw = createRequire(import.meta.url)("playwright");
const APP="http://localhost:5173", EVENT="00000000-0000-4000-8000-000000000020", out=process.argv[2];
const b = await pw.chromium.launch();
for (const [sz,opts] of [["d",{viewport:{width:1440,height:1000}}],["m",{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]) {
const ctx = await b.newContext(opts);
await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
const page = await ctx.newPage();
await page.goto(`${APP}/login`); await page.waitForFunction(() => window.sceneMock?.schedule && navigator.serviceWorker?.controller, null, { timeout: 20000 });
await page.evaluate(async (E) => { try{window.sceneMock.demo.seedDemoRoster(40);}catch{}; window.sceneMock.operator.setLifecycle(E,"ACTIVE",2); const h={"Content-Type":"application/json","X-XSRF-TOKEN":"dev-csrf"}; await fetch("/api/v1/operator/auth/login",{method:"POST",headers:h,body:JSON.stringify({userId:"00000000-0000-4000-8000-000000000001"})}); try { const g=window.sceneMock.groups; const bd=g.readBoard(E,"00000000-0000-4000-8000-000000000001"); const r=g.publish(E,"00000000-0000-4000-8000-000000000001",{expectedBoardVersion:bd.boardVersion,confirmUnassigned:true}); window.__pub=JSON.stringify(r).slice(0,200)+" groups:"+(bd.groups?bd.groups.length:"?"); } catch(e){ console.log(String(e)); } const st=[]; for (let i=1;i<=4;i++) { const r=await fetch(`/api/v1/operator/events/${E}/rooms`,{method:"POST",headers:h,body:JSON.stringify({name:`${100+i}호`,capacity:6})}); st.push(r.status);} window.__rooms=st.join(","); }, EVENT);
await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/login?next=/events/${EVENT}/rooms`);
await page.locator("form button[type=submit]").last().click(); await page.waitForURL(/rooms/); await page.waitForTimeout(1500);
const sec = page.locator(".event-rooms__batch"); await sec.waitFor({ timeout: 6000 }).catch(() => {});
console.log(sz, await sec.count());
for (const theme of ["light","dark"]) {
  await page.evaluate((t)=>{ if(t==="dark") document.documentElement.setAttribute("data-theme","dark"); else document.documentElement.removeAttribute("data-theme"); }, theme);
  if (await sec.count()) { await sec.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await sec.screenshot({ path: `${out}/rooms-batch-${theme}-${sz}.png` }); }
}
await ctx.close(); }
await b.close();
