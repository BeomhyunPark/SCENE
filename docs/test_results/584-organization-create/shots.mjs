// #584 captures against a real local server: backend `bootRun --spring.profiles.active=local`
// (Postgres 17, Flyway V34) and the production frontend build (`pnpm build && vite preview`, so
// prototypeScreensEnabled() is false). The session comes from the local-profile dev login API,
// because a production build has no dev login button and Google is not reachable here.
// Usage: node shots.mjs <baseUrl> <outDir>
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const require = createRequire(execSync("npm root -g").toString().trim() + "/");
const { chromium } = require("playwright");

const base = process.argv[2] ?? "http://localhost:4173";
const out = process.argv[3] ?? ".";
const OWNER = "00000000-0000-4000-8000-000000000001";
const runs = [
  { width: 1440, height: 900, user: "00000000-0000-4000-8000-000000000584", email: "saebit@example.com",
    values: ["새빛교회", "서울 강남구", "02-123-4567", "박새빛 목사"] },
  { width: 390, height: 844, user: "00000000-0000-4000-8000-000000000585", email: "hanbit@example.com",
    values: ["한빛선교회", "부산 해운대구", "051-987-6543", "최한빛"] },
];
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);

async function devLogin(page, userId, email) {
  return page.evaluate(async ({ userId, email }) => {
    document.cookie = "XSRF-TOKEN=shot-csrf; path=/";
    const response = await fetch("/api/v1/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "shot-csrf" },
      body: JSON.stringify(email ? { userId, email } : { userId }),
      credentials: "include",
    });
    return response.status;
  }, { userId, email });
}

async function api(page, method, path, body) {
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "shot-csrf" },
      body: body ? JSON.stringify(body) : undefined,
      credentials: "include",
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { method, path, body });
}

const browser = await chromium.launch();
for (const run of runs) {
  const w = run.width;
  const context = await browser.newContext({ viewport: { width: run.width, height: run.height }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const shot = (name) => page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });

  // Signed out: the invitation notice offers registration, and registration asks for login first.
  await page.goto(`${base}/find-organization`);
  await page.getByRole("button", { name: "새 교회·단체 등록" }).waitFor();
  await shot("1-invite-notice");
  await page.getByRole("button", { name: "새 교회·단체 등록" }).click();
  await page.waitForURL(/\/login\?next=%2Fregister-organization/);
  check(`${w} signed-out register → login`, true, page.url().replace(base, ""));

  // Signed in with no organization: the empty event screen.
  check(`${w} dev login`, (await devLogin(page, run.user, run.email)) === 200);
  await page.goto(`${base}/events`);
  await page.getByText("아직 들어간 조직이 없어요").waitFor();
  await shot("2-no-organization");
  await page.getByRole("button", { name: "새 교회·단체 등록" }).click();
  await page.getByRole("textbox", { name: "교회·단체명" }).waitFor();
  check(`${w} no sample duplicate in production build`, (await page.getByText("사랑교회").count()) === 0
    && (await page.getByRole("button", { name: /가입 요청/ }).count()) === 0);
  await shot("3-register");

  const labels = ["교회·단체명", "지역", "대표 연락처", "대표자 또는 담당 목회자 성명"];
  for (let i = 0; i < labels.length; i++) await page.getByRole("textbox", { name: labels[i] }).fill(run.values[i]);
  await page.getByRole("button", { name: "교회·단체 만들기" }).click();
  await page.getByRole("dialog", { name: "조직을 만들 권한이 있나요?" }).waitFor();
  await shot("4-authority");
  await page.getByRole("button", { name: "권한이 있어요, 만들기" }).click();
  await page.getByRole("heading", { name: `${run.values[0]}의 행사` }).waitFor();
  check(`${w} created → events`, page.url().endsWith("/events"), page.url().replace(base, ""));
  await shot("5-created");

  // Server: OWNER membership, values stored, a second create refused.
  const spaces = await api(page, "GET", "/api/v1/operator/spaces");
  const mine = spaces.body.items[0];
  check(`${w} one space as OWNER`, spaces.body.items.length === 1 && mine.role === "OWNER", JSON.stringify(mine));
  const profile = await api(page, "GET", `/api/v1/operator/spaces/${mine.spaceId}/profile`);
  check(`${w} four values stored`, JSON.stringify([profile.body.name, profile.body.region, profile.body.contactPhone, profile.body.leaderName]) === JSON.stringify(run.values));
  const again = await api(page, "POST", "/api/v1/operator/spaces", {
    name: "두 번째", region: "r", contactPhone: "p", leaderName: "l", authorityConfirmed: true });
  check(`${w} second create refused`, again.status === 409 && again.body.code === "CONFLICT", `${again.status} ${again.body?.code}`);

  // Already in an organization: no registration on the notice, registration redirects.
  await page.goto(`${base}/find-organization`);
  await page.getByRole("button", { name: "행사 화면으로" }).waitFor();
  await page.waitForTimeout(500);
  check(`${w} member sees no register on notice`, (await page.getByRole("button", { name: "새 교회·단체 등록" }).count()) === 0);
  await page.goto(`${base}/register-organization`);
  await page.waitForURL(/\/events$/);
  check(`${w} member /register-organization → /events`, true);

  // Organization settings: the same four values, edited in one place.
  await page.goto(`${base}/settings`);
  await page.getByRole("heading", { name: "조직 정보" }).waitFor();
  await page.getByRole("textbox", { name: "교회·단체명" }).waitFor();
  await shot("6-settings");
  await page.getByRole("textbox", { name: "지역" }).fill(`${run.values[1]} 1`);
  await page.getByRole("button", { name: "저장" }).click();
  await page.getByText("저장했어요.").waitFor();
  await shot("7-settings-saved");
  const after = await api(page, "GET", `/api/v1/operator/spaces/${mine.spaceId}/profile`);
  check(`${w} settings save reaches the server`, after.body.region === `${run.values[1]} 1`);
  await context.close();
}

// A space made before #584 (the local seed, like the bootstrap space): empty values for its OWNER.
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await context.newPage();
await page.goto(`${base}/`);
await devLogin(page, OWNER, "local-owner@example.com");
await page.goto(`${base}/settings`);
await page.getByRole("textbox", { name: "교회·단체명" }).waitFor();
await page.screenshot({ path: `${out}/8-settings-existing-1440.png`, fullPage: true });
const staff = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const staffPage = await staff.newPage();
await staffPage.goto(`${base}/`);
await devLogin(staffPage, "00000000-0000-4000-8000-000000000003", null);
await staffPage.goto(`${base}/settings`);
await staffPage.getByRole("heading", { name: "조직에서 나가기" }).waitFor();
check("MEMBER settings has no 조직 정보", (await staffPage.getByRole("heading", { name: "조직 정보" }).count()) === 0);
await browser.close();
console.log(results.join("\n"));
