// Shared mock setup for the 4주차 re-check (2026-12-03): VITE_API_MOCK=1 Vite on :5199. Opens the app, seeds a
// 2027-01-22 retreat with four applicants, puts three in groups and rooms (one stays 미배정), logs in as the
// local owner and moves inside the app (a full reload would drop the mock login and stores).
const { chromium } = require("playwright");
const APP = "http://localhost:5199";

async function open(browser, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => window.sceneMock && navigator.serviceWorker.controller, null, { timeout: 30000 });
  const seeded = await page.evaluate(async () => {
    const seed = await import("/src/test/summarySeed.ts");
    const ps = await import("/src/mocks/participantStore.ts");
    const groups = await import("/src/mocks/groupStore.ts");
    const rooms = await import("/src/mocks/roomBoardStore.ts");
    const fx = await import("/src/mocks/fixtures/seed.ts");
    const session = await import("/src/api/session.ts");
    const r = seed.seedRetreat();
    const people = [["김하나", "94", "opt_female"], ["이조원", "93", "opt_female"], ["박두리", "95", "opt_male"], ["최세나", "96", "opt_male"]];
    const apps = people.map(([n, c, g]) => r.apply({ NAME: n, COHORT: c, GENDER: { optionId: g }, ATTENDANCE: { optionId: "opt_full" } }));
    const part = (a) => ps.tableApplications(seed.RETREAT).find((row) => row.applicationId === a).participantId;
    const ids = apps.map(part);
    groups.seedAssignment(seed.RETREAT, ids[0], { groupId: "g-1", name: "1조", leader: true });
    groups.seedAssignment(seed.RETREAT, ids[1], { groupId: "g-1", name: "1조", leader: false });
    groups.seedAssignment(seed.RETREAT, ids[2], { groupId: "g-2", name: "2조", leader: true });
    const [roomF, roomM] = rooms.seedRooms(seed.RETREAT, 2);
    rooms.placeAsOtherOperator(seed.RETREAT, ids[0], roomF);
    rooms.placeAsOtherOperator(seed.RETREAT, ids[1], roomF);
    rooms.placeAsOtherOperator(seed.RETREAT, ids[2], roomM);
    await session.login({ userId: fx.localUsers[0].userId });
    return { eventId: seed.RETREAT, apps };
  });
  const go = async (path) => {
    await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  return { ctx, page, go, overflow, errors, ...seeded };
}

module.exports = { chromium, open, APP, DESKTOP: { width: 1440, height: 900 }, PHONE: { width: 390, height: 844 } };
