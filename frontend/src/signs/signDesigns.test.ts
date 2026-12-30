import { describe, expect, it } from "vitest";
import type { Printout } from "../api/printout";
import type { PublishedSchedule } from "../api/schedule";
import { SIGN, DESIGNS, makeDesign, recolor } from "./signDesigns";
import { placeNames, rideSigns, roomSigns } from "./signData";
import { defaultSettings, readSettings } from "./signSettings";

const input = { color: "#0e6a7a", roster: false, arrow: false, photo: "/poster.jpg", tag: null };

describe("표지 디자인", () => {
  it.each(DESIGNS.flatMap((key) => [{ roster: true }, { arrow: true }, {}].map((way) => [key, way] as const)))("%s %o: 모든 요소가 A4 안에 있다", (key, way) => {
    const { front } = makeDesign(key, { ...input, ...way });
    for (const e of front.elements) {
      expect(e.x).toBeGreaterThanOrEqual(0);
      expect(e.y).toBeGreaterThanOrEqual(0);
      expect(e.x + e.w).toBeLessThanOrEqual(SIGN.widthMm + 0.1);
      expect(e.y + e.h).toBeLessThanOrEqual(SIGN.heightMm + 0.1);
    }
    if (key === "tag") return;
    expect(front.elements.some((e) => e.type === "text" && e.text.includes("{이름}"))).toBe(true);
    expect(front.elements.some((e) => e.type === "roster")).toBe("roster" in way);
    expect(front.elements.some((e) => e.type === "arrow")).toBe("arrow" in way);
  });

  it("하나씩 다른 색으로 찍을 때 그림과 글자 색이 함께 바뀐다", () => {
    const before = makeDesign("sunrise", input);
    const after = recolor(before, "#0e6a7a", "#b3261e");
    expect(after.front.elements.find((e) => e.type === "art")).toMatchObject({ color: "#b3261e" });
    expect(JSON.stringify(after)).not.toContain("#0e6a7a");
  });
});

const ride = { rideId: "r", leg: "OUTBOUND", name: "1호차", meetingPoint: "교회 앞", departureDay: 2, departureTime: "08:00", members: [] } as const;
const printout = (rides: unknown[]) =>
  ({ groups: { groups: [] }, rooms: { rooms: [{ roomId: "a", name: "301호", locationNote: null, members: [] }] }, rides: { publishedAt: null, rides } }) as unknown as Printout;

describe("표지에 쓰는 것", () => {
  it("차량은 출발 날짜와 시각을 쓰고, 돌아오는 차도 있으면 어느 쪽인지 쓴다", () => {
    const days = ["2027-01-22", "2027-01-29"];
    expect(rideSigns(printout([ride]), days)[0].sub).toBe("1월 29일 08:00 출발 · 교회 앞");
    expect(rideSigns(printout([ride, { ...ride, leg: "RETURN", departureDay: null, meetingPoint: null }]), days).map((s) => s.sub)).toEqual([
      "갈 때 · 1월 29일 08:00 출발 · 교회 앞",
      "올 때 · 08:00 출발",
    ]);
    expect(roomSigns(printout([]))[0]).toMatchObject({ name: "301호", sub: "" });
  });

  it("장소는 전체 공개 일정에서 한 번씩만 읽는다", () => {
    const items = [
      { place: "식당", audience: "ALL" },
      { place: " 식당 ", audience: "ALL" },
      { place: "운영실", audience: "STAFF" },
      { place: "조장실", audience: "LEADERS" },
      { place: null, audience: "ALL" },
    ];
    expect(placeNames({ items } as unknown as PublishedSchedule)).toEqual(["식당"]);
  });

  it("아이 행사는 명단을 끈 채 시작하고, 모르는 모양의 저장값은 버린다", () => {
    expect(defaultSettings(true).kinds.room.roster).toBe(false);
    expect(defaultSettings(false).kinds.room.roster).toBe(true);
    expect(readSettings({ ...defaultSettings(false), design: "band" })?.design).toBeNull();
    expect(readSettings({ kinds: {} })).toBeNull();
  });
});
