// 참가자·공개 화면 주 동작 버튼 전/후 캡처. VITE_API_MOCK=1 Vite에 붙여 쓴다.
// Usage: node shots.mjs <appUrl> <outDir> <prefix: before|after>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [APP, outDir, prefix = "after"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EVENT = "00000000-0000-4000-8000-000000000020";
const OWNER = "00000000-0000-4000-8000-000000000001";
const MEMBER = "00000000-0000-4000-8000-000000000005";
const SIZES = {
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  430: { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true },
  1280: { viewport: { width: 1280, height: 900 } },
};
const browser = await chromium.launch();
const go = (page, path) =>
  page.evaluate((to) => {
    history.pushState({}, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
const measured = [];

async function open(size, path = "/login") {
  const ctx = await browser.newContext({ ...SIZES[size], deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.addCookies([{ name: "XSRF-TOKEN", value: "dev-csrf", url: APP }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date("2027-01-05T03:00:00Z"));
  await page.goto(`${APP}${path}`);
  await page.waitForFunction(() => window.sceneMock?.forms && navigator.serviceWorker?.controller, null, { timeout: 20000 });
  return { ctx, page };
}

/** An open form with one applicant (김가람, 010-2222-3300, 730914). */
async function seed(page, { tempPin = false } = {}) {
  return page.evaluate(
    ({ EVENT, OWNER, tempPin }) => {
      const { operator, forms, participants } = window.sceneMock;
      operator.setLifecycle(EVENT, "ACTIVE", 2);
      const form = forms.createForm(EVENT, OWNER, {});
      forms.setAccepting(EVENT, form.formId, OWNER, { acceptingApplications: true });
      const answers = form.fields.flatMap((field) =>
        field.systemKey === "NAME"
          ? [{ fieldId: field.fieldId, text: "김가람" }]
          : field.systemKey === "PHONE"
            ? [{ fieldId: field.fieldId, text: "010-2222-3300" }]
            : [],
      );
      const done = participants.submitPublicApplication(EVENT, form.formId, { answers, pin: "730914" });
      let pin = "730914";
      if (tempPin) pin = participants.resetParticipantPin(EVENT, done.participantId);
      return { formId: form.formId, participantId: done.participantId, pin };
    },
    { EVENT, OWNER, tempPin },
  );
}

async function signIn(page, pin) {
  await page.evaluate(
    ({ EVENT, pin }) => window.sceneMock.participants.openParticipantSession(EVENT, { name: "김가람", phone: "010-2222-3300", pin }),
    { EVENT, pin },
  );
}

async function shot(page, name, size, buttons) {
  await page.waitForTimeout(400);
  for (const label of buttons) {
    const el = page.getByRole("button", { name: label, exact: true }).or(page.getByRole("link", { name: label, exact: true })).first();
    await el.waitFor({ timeout: 8000 });
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    measured.push(`${prefix}\t${size}\t${name}\t${label}\t${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  await page.screenshot({ path: `${outDir}/${prefix}-${name}-${size}.png`, fullPage: true });
}

const SCREENS = {
  async signup(size) {
    const { ctx, page } = await open(size, "/signup");
    await shot(page, "signup", size, ["계정 만들기"]);
    await ctx.close();
  },
  async "verify-email"(size) {
    const { ctx, page } = await open(size, "/verify-email");
    await shot(page, "verify-email", size, ["나중에 하기", "확인"]);
    await ctx.close();
  },
  async forgot(size) {
    const { ctx, page } = await open(size, "/forgot-password");
    await shot(page, "forgot", size, ["재설정 코드 보내기"]);
    await ctx.close();
  },
  async reset(size) {
    const { ctx, page } = await open(size, "/reset-password");
    await shot(page, "reset", size, ["비밀번호 변경"]);
    await ctx.close();
  },
  async register(size) {
    const { ctx, page } = await open(size, "/register-organization");
    await shot(page, "register", size, ["교회·단체 만들기"]);
    await ctx.close();
  },
  async apply(size) {
    const { ctx, page } = await open(size);
    const { formId } = await seed(page);
    await go(page, `/apply/${EVENT}/${formId}`);
    await shot(page, "apply", size, ["신청하기"]);
    await ctx.close();
  },
  async "apply-done"(size) {
    const { ctx, page } = await open(size);
    const { formId } = await seed(page);
    await page.evaluate(() => window.sceneMock.participants.clearParticipant());
    await go(page, `/apply/${EVENT}/${formId}`);
    await page.getByLabel("이름").fill("이나래");
    await page.getByLabel("전화").fill("010-4444-5500");
    await page.getByLabel("또래").fill("94");
    await page.getByLabel("숫자 6자리").fill("730914");
    await page.getByLabel("한 번 더").fill("730914");
    await page.getByRole("button", { name: "신청하기" }).click();
    await shot(page, "apply-done", size, ["내 신청 보기"]);
    await ctx.close();
  },
  async "participant-signin"(size) {
    const { ctx, page } = await open(size);
    await seed(page);
    await page.evaluate(() => window.sceneMock.participants.clearParticipant());
    await go(page, `/participate/${EVENT}`);
    await shot(page, "participant-signin", size, ["들어가기"]);
    await ctx.close();
  },
  async "participant-newpin"(size) {
    const { ctx, page } = await open(size);
    const { pin } = await seed(page, { tempPin: true });
    await signIn(page, pin);
    await go(page, `/participate/${EVENT}`);
    await shot(page, "participant-newpin", size, ["번호 정하기"]);
    await ctx.close();
  },
  async "me-edit"(size) {
    const { ctx, page } = await open(size);
    await seed(page);
    await signIn(page, "730914");
    await go(page, `/participate/${EVENT}/me/edit`);
    await shot(page, "me-edit", size, ["저장하기", "그만두기"]);
    await ctx.close();
  },
  async "me-pin"(size) {
    const { ctx, page } = await open(size);
    await seed(page);
    await signIn(page, "730914");
    await go(page, `/participate/${EVENT}/me`);
    await page.getByRole("button", { name: "숫자 6자리 바꾸기" }).click();
    await shot(page, "me-pin", size, ["번호 바꾸기", "그만두기"]);
    await ctx.close();
  },
  async invitation(size) {
    const { ctx, page } = await open(size);
    const link = await page.evaluate(
      async ({ EVENT, OWNER }) => {
        const post = (path, body) =>
          fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
            body: JSON.stringify(body),
          }).then((r) => r.text()).then((t) => (t ? JSON.parse(t) : null));
        window.sceneMock.operator.setLifecycle(EVENT, "ACTIVE", 2);
        await post("/api/v1/operator/auth/login", { userId: OWNER });
        const issued = await post(`/api/v1/operator/events/${EVENT}/invitations`, { email: "member@example.com", role: "STAFF" });
        await post("/api/v1/operator/auth/logout", {});
        const outbox = await import("/src/mocks/mailOutbox.ts");
        return issued?.link ?? outbox.mailedLinks().at(-1);
      },
      { EVENT, OWNER },
    );
    await page.evaluate(
      (MEMBER) =>
        fetch("/api/v1/operator/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" },
          body: JSON.stringify({ userId: MEMBER, email: "member@example.com" }),
        }),
      MEMBER,
    );
    await go(page, link);
    await shot(page, "invitation", size, ["초대 수락"]);
    await ctx.close();
  },
};

const only = process.argv[5]?.split(",");
for (const [name, run] of Object.entries(SCREENS)) {
  if (only && !only.includes(name)) continue;
  for (const size of [390, 430, 1280]) {
    try {
      await run(size);
    } catch (error) {
      measured.push(`${prefix}\t${size}\t${name}\tFAILED ${String(error).split("\n")[0]}`);
    }
  }
}
writeFileSync(`${outDir}/${prefix}-sizes.tsv`, measured.join("\n") + "\n");
console.log(measured.join("\n"));
await browser.close();
