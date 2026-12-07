// 참가자 화면 준비: #654 shots.mjs(648-participant-audit)의 seed를 그대로 옮겼다.
const OWNER = "00000000-0000-4000-8000-000000000001";
async function seed(page) {
  return page.evaluate(async (OWNER) => {
    const api = async (method, path, data) => {
      const res = await fetch(path, { method, headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": "dev-csrf" }, body: data === undefined ? undefined : JSON.stringify(data) });
      const text = await res.text();
      if (res.status >= 300) throw new Error(`${method} ${path} ${res.status} ${text}`);
      return text ? JSON.parse(text) : null;
    };
    await api("POST", "/api/v1/operator/auth/login", { userId: OWNER });
    const spaces = await api("GET", "/api/v1/operator/spaces");
    const spaceId = (spaces.items ?? spaces)[0].spaceId;
    const { eventId } = await api("POST", `/api/v1/operator/spaces/${spaceId}/events`, { name: "2027 겨울 청년 수련회", eventType: "RETREAT", startDate: "2027-01-22", endDate: "2027-01-24", place: "양평 수양관" });
    const E = (s) => `/api/v1/operator/events/${eventId}${s}`;
    const { formId } = await api("POST", E("/forms"), {});
    const ev = await api("GET", E(""));
    await api("POST", E("/activate"), { expectedLifecycleVersion: ev.lifecycleVersion ?? 0 });
    await api("PATCH", E(`/forms/${formId}`), { acceptingApplications: true, acceptingEdits: true });
    const form = await api("GET", E(`/forms/${formId}`));
    const f = Object.fromEntries(form.fields.map((x) => [x.presetKey ?? x.systemKey ?? x.fieldId, x]));
    const apply = (name, n) => {
      const answers = [{ fieldId: f.NAME.fieldId, text: name }, { fieldId: f.PHONE.fieldId, text: `010-4630-000${n}` }];
      if (f.COHORT) answers.push({ fieldId: f.COHORT.fieldId, text: `9${n}` });
      return api("POST", `/api/v1/public/events/${eventId}/forms/${formId}/applications`, { pin: "730914", answers });
    };
    const narae = await apply("박나래", 2);
    const garam = await apply("김가람", 1);
    for (const [day, startTime, title, place, category] of [[1, "15:00", "도착·등록", "본관 로비", "OTHER"], [1, "18:00", "저녁 식사", "식당", "MEAL"], [2, "08:00", "아침 식사", "식당", "MEAL"]]) {
      await api("POST", E("/schedule/items"), { day, startTime, title, place, category, audience: [{ type: "ALL" }], publish: true });
    }
    const groupId = (await api("POST", E("/groups"), { name: "1조" })).group.groupId;
    await api("POST", E("/group-assignments"), { changes: [garam, narae].map((p) => ({ participantId: p.participantId, fromGroupId: null, toGroupId: groupId })) });
    const board = await api("GET", E("/group-board"));
    await api("POST", E("/groups/publish"), { expectedBoardVersion: board.boardVersion, confirmUnassigned: true });
    const r301 = (await api("POST", E("/rooms"), { name: "301호", locationNote: "본관 3층 계단 옆", capacity: 6 })).room.roomId;
    await api("POST", E("/room-assignments"), { changes: [garam, narae].map((p) => ({ participantId: p.participantId, fromRoomId: null, toRoomId: r301 })) });
    const rb = await api("GET", E("/room-board"));
    await api("POST", E("/rooms/publish"), { expectedBoardVersion: rb.boardVersion, confirmUnassigned: true, confirmNotLodging: true });
    await api("POST", `/api/v1/public/events/${eventId}/participant-sessions`, { name: "김가람", phone: "010-4630-0001", pin: "730914" }).catch(() => null);
    return { eventId, formId };
  }, OWNER);
}
export function screens({ open, go, shot }) {
  return {
    async apply(size) {
      const { ctx, page } = await open(size);
      await page.clock.install({ time: new Date("2027-01-22T10:10:00Z") });
      const { eventId, formId } = await seed(page);
      await page.evaluate(() => window.sceneMock.participants.clearParticipant());
      await go(page, `/apply/${eventId}/${formId}`);
      await page.getByRole("button", { name: "신청하기" }).waitFor();
      await page.getByLabel(/^이름/).fill("이나래");
      await page.getByLabel(/^전화/).fill("010-4444-5500");
      await page.getByLabel(/^또래/).fill("94").catch(() => null);
      await page.getByLabel("숫자 6자리").fill("730914");
      await page.getByLabel("한 번 더").fill("730914");
      await page.getByRole("button", { name: "신청하기" }).click();
      await page.getByRole("heading", { level: 1 }).filter({ hasText: "신청했어요" }).waitFor();
      await shot(page, "apply-done", size);
      await page.evaluate(() => window.sceneMock.participants.clearParticipant());
      await go(page, `/participate/${eventId}`);
      await page.waitForTimeout(800);
      await shot(page, "signin", size);
      await ctx.close();
    },
    async app(size) {
      const { ctx, page } = await open(size);
      const { eventId } = await seed(page);
      for (const [name, path] of [["p-home", ""], ["p-schedule", "/schedule"], ["p-rooms", "/rooms"], ["p-group", "/group"]]) {
        await go(page, `/participate/${eventId}${path}`);
        await shot(page, name, size);
      }
      await ctx.close();
    },
  };
}
