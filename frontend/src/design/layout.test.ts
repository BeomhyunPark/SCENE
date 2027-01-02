import { describe, expect, it } from "vitest";
import type { Slot } from "../api/eventDesignAi";
import { slotOf } from "./letterEdit";
import { layOut, overlap, type Ground, type Measure } from "./layout";

const FACTS = { event: "2027 성탄 발표회", dates: "12.24", days: "금", place: "본당", church: "한빛교회" };
const PALETTE = { paper: "#ffffff", ink: "#111111", color: "#0f4f57", onArt: "#f4f2e6" };
/** 한 글자가 크기의 0.9배. */
const measure: Measure = (text) => [...text].length * 90;
const dark: Ground = () => ({ dark: 0.01, light: 0.03 });
const slot = (name: Slot["slot"], more: Partial<Slot>): Slot => ({ slot: name, text: "", x: 80, y: 300, size: 60, font: "gothic", weight: 700, color: "#ffffff", align: "left", tracking: 0, rotate: 0, vertical: false, ...more });
const poster = (title: Partial<Slot> = {}): Slot[] => [
  slot("title", { text: "첫 소리", size: 200, ...title }),
  slot("dates", { y: 700, size: 90 }),
  slot("event", { y: 900, size: 40 }),
  slot("place", { y: 1000, size: 40 }),
];
const lay = (slots: Slot[], ground = dark, facts = FACTS, verse = "", own = false) => layOut("poster", slots, facts, verse, PALETTE, measure, ground, own);
const find = (laid: ReturnType<typeof lay>, name: string) => laid.placed.find((one) => one.slot === name)!;

describe("글자 자리 맞추기", () => {
  it("좋은 자리는 그대로 두고 앱에 있는 글을 넣는다", () => {
    const laid = lay(poster());
    expect(laid.notes).toEqual([]);
    expect(laid.placed.map((one) => one.text)).toEqual(["첫 소리", "12.24", "2027 성탄 발표회", "본당"]);
    expect(find(laid, "title")).toMatchObject({ x: 80, y: 300, size: 200, color: "#ffffff" });
  });

  it("긴 제목은 줄이고, 화면을 벗어나면 안으로 옮긴다", () => {
    const long = find(lay(poster({ text: "모든 것을 새롭게 하시네" })), "title");
    expect(long.box.x0).toBeGreaterThanOrEqual(43.9);
    expect(long.box.x1).toBeLessThanOrEqual(956.1);
    expect(lay(poster({ text: "모든 것을 새롭게 하시네" })).notes[0]).toMatch(/title "모든 것을 새롭게 하시네"이 자리를 넘어서/);
    expect(find(lay(poster({ y: 20 })), "title").box.y0).toBeGreaterThanOrEqual(43.9);
  });

  it("긴 이름과 말씀은 잘리지 않게 줄을 나누고, 아랫글을 덮지 않는다", () => {
    const long = { ...FACTS, event: "2027 서울동부노회 중고등부연합회 주최 제42회 겨울 연합 수련회 및 찬양 집회 다시 처음으로", place: "경기도 가평군 설악면 유명산길 61-43 푸른숲청소년수련원 대강당" };
    const slots = [...poster().slice(0, 2), slot("event", { y: 1200, size: 40 }), slot("place", { y: 1260, size: 40 }), slot("verse", { x: 500, y: 1330, size: 30, align: "center" })];
    const laid = lay(slots, dark, long, "너희는 세상의 빛이라 산 위에 있는 동네가 숨겨지지 못할 것이요 사람이 등불을 켜서 (마 5:14)");
    const [event, place, verse] = ["event", "place", "verse"].map((name) => find(laid, name));
    expect(event.lines.length).toBeGreaterThan(1);
    expect(event.lines.join(" ")).toBe(long.event);
    expect(event.lines[0]).toMatch(/주최$/);
    expect(verse.lines.at(-1)).toMatch(/\(마 5:14\)$/);
    for (const one of laid.placed) {
      expect(one.box.x0).toBeGreaterThanOrEqual(43.9);
      expect(one.box.x1).toBeLessThanOrEqual(956.1);
      expect(one.box.y1).toBeLessThanOrEqual(1370.1);
    }
    expect(overlap(event.box, place.box) + overlap(place.box, verse.box)).toBe(0);
    expect(laid.notes).toEqual([]);

    // 직접 수정하기로 열었다 저장해도 그대로다.
    const again = lay(laid.placed.map(slotOf), dark, long, verse.text, true);
    expect(again.placed.map(({ lines, size }) => [lines, size.toFixed(0)])).toEqual(laid.placed.map(({ lines, size }) => [lines, size.toFixed(0)]));
    again.placed.forEach((one, i) => expect(Math.abs(one.box.y0 - laid.placed[i].box.y0)).toBeLessThan(0.5));

    // 그 뒤에 행사 이름이 바뀌면 적어 둔 줄은 쓰지 않는다.
    expect(find(lay(laid.placed.map(slotOf), dark, FACTS, "", true), "event").lines).toEqual([FACTS.event]);
  });

  it("AI가 나눠 적은 줄은 그 크기와 자리 그대로 둔다", () => {
    const event = "2027 서울동부노회 중고등부연합회 주최\n제42회 겨울 연합 수련회 및 찬양 집회";
    const place = "가평 푸른숲청소년수련원\n대강당 및 본관 3층 세미나실";
    const long = { ...FACTS, event: event.replace("\n", " "), place: place.replace("\n", " ") };
    // 현수막의 정보 기둥: 두 줄, 날짜, 두 줄이 위아래를 거의 채운다.
    const pillar = { x: 2000, weight: 700 };
    const slots = [
      slot("title", { text: "첫 소리", x: 230, y: 640, size: 400 }),
      slot("event", { ...pillar, text: event, y: 210, size: 110 }),
      slot("dates", { ...pillar, y: 580, size: 210, weight: 900 }),
      slot("place", { ...pillar, text: place, y: 740, size: 110 }),
    ];
    const laid = layOut("banner", slots, long, "", PALETTE, measure, dark);
    expect(laid.notes).toEqual([]);
    expect(find(laid, "event")).toMatchObject({ lines: event.split("\n"), size: 110 });
    expect(find(laid, "event").y).toBeCloseTo(210, 0);
    expect(find(laid, "dates")).toMatchObject({ size: 210 });
    expect(find(laid, "place").lines).toEqual(place.split("\n"));
    expect(find(laid, "place").size).toBeCloseTo(110 * 0.88, 0);
  });

  it("행사 이름은 굵게, 바로 아래 장소와 교회는 가늘고 조금 작게 둔다", () => {
    const laid = lay([...poster(), slot("church", { y: 1060, size: 40 })]);
    expect(["event", "place", "church"].map((name) => find(laid, name)).map(({ weight, size }) => [weight, size])).toEqual([[700, 40], [400, 35.2], [400, 35.2]]);
    expect(find(lay([...poster(), slot("church", { y: 1060, size: 40 })], dark, FACTS, "", true), "place")).toMatchObject({ weight: 700, size: 40 });
  });

  it("옆에 다른 글이 있으면 그 앞에서 줄을 나누고, 자리가 모자라 많이 줄어들면 알린다", () => {
    const slots = [slot("title", { text: "첫 소리", size: 200 }), slot("event", { y: 700, size: 50 }), slot("dates", { x: 560, y: 720, size: 90 }), slot("place", { y: 1200, size: 40 })];
    const long = { ...FACTS, event: "2027 한빛교회 중고등부 연합 겨울수련회" };
    const laid = lay(slots, dark, long);
    const [event, dates] = ["event", "dates"].map((name) => find(laid, name));
    expect(event.lines.length).toBeGreaterThan(1);
    expect(overlap(event.box, dates.box)).toBe(0);
    expect(laid.notes).toEqual([]);

    const tight = [slot("title", { text: "첫", x: 1100, y: 900, size: 900 }), slot("event", { x: 100, y: 300, size: 90 }), slot("dates", { x: 100, y: 500, size: 150 }), slot("place", { x: 100, y: 640, size: 90 })];
    const tell = (event: string) => layOut("card", tight, { ...FACTS, event }, "", PALETTE, measure, dark).notes.join();
    expect(tell(long.event)).toBe("");
    expect(tell("2027서울동부노회중고등부연합회제42회겨울연합수련회")).toMatch(/event이 놓일 자리가 좁아/);
  });

  it("나란한 세 칸은 줄이 늘어도 첫 줄을 맞추고, 옆으로 세운 이름은 한 줄로 둔다", () => {
    const long = { ...FACTS, event: "2027 한빛교회 중고등부 연합 겨울수련회" };
    const cells = [slot("event", { x: 60, y: 90, size: 30 }), slot("dates", { x: 380, y: 90, size: 30 }), slot("place", { x: 700, y: 90, size: 30 }), slot("title", { text: "첫 소리", x: 60, y: 1340, size: 230 })];
    const laid = lay(cells, dark, long);
    expect(find(laid, "event").lines.length).toBeGreaterThan(1);
    expect(find(laid, "event").y).toBeCloseTo(90);
    expect(laid.notes).toEqual([]);

    const side = lay([slot("event", { x: 60, y: 60, size: 32, rotate: 90 }), slot("title", { text: "첫 소리", x: 180, y: 400, size: 200 }), slot("dates", { x: 220, y: 980, size: 120 }), slot("place", { x: 226, y: 1060, size: 32 })], dark, long);
    expect(find(side, "event").lines).toEqual([long.event]);
    expect(find(side, "event").box.x1).toBeLessThan(100);
    expect(side.notes).toEqual([]);
  });

  it("아무리 긴 제목도 잘리지 않고, 같은 글은 한 번만 놓는다", () => {
    const title = find(lay(poster({ text: "우리가 함께 걸어온 길 위에서 다시 만난 은혜와 사랑" })), "title");
    expect(title.box.x0).toBeGreaterThanOrEqual(43.9);
    expect(title.box.x1).toBeLessThanOrEqual(956.1);
    expect(lay([...poster(), slot("event", { y: 1100, size: 40 })]).placed.filter((one) => one.slot === "event")).toHaveLength(1);
  });

  it("배경과 비슷한 글자색은 이 디자인의 읽히는 색으로 바꾸고, 그래도 안 읽히면 알린다", () => {
    expect(find(lay(poster({ color: "#101010" })), "title").color).toBe("#ffffff");
    const mixed: Ground = () => ({ dark: 0.02, light: 0.9 });
    const laid = lay(poster(), mixed);
    expect(laid.placed.every((one) => one.calm)).toBe(true);
    expect(laid.notes.some((note) => note.includes("묻혀"))).toBe(true);
  });

  it("여러 줄 가운데 한 줄만 그림에 묻혀도 알린다", () => {
    // 첫 줄의 오른쪽 일부만 검은 그림. 묶음 전체로 보면 적은 몫이다.
    const patch: Ground = (box) => (box.y1 - box.y0 < 60 && box.y0 < 1000 ? { dark: 0.01, light: 0.8 } : { dark: 0.75, light: 0.85 });
    const slots = [slot("title", { text: "첫 소리", size: 200, color: "#111111" }), slot("dates", { y: 700, size: 90, color: "#111111" }), slot("event", { y: 1030, size: 40, color: "#111111" }), slot("place", { y: 1300, size: 40, color: "#111111", text: "" })];
    const long = { ...FACTS, event: "2027 서울동부노회 중고등부연합회 주최 제42회 겨울 연합 수련회" };
    const laid = lay(slots.map((one) => (one.slot === "event" ? { ...one, text: "2027 서울동부노회 중고등부연합회 주최\n제42회 겨울 연합 수련회", y: 980 } : one)), patch, long, "", true);
    expect(find(laid, "event").lines).toHaveLength(2);
    expect(find(laid, "event").calm).toBe(true);
    expect(find(laid, "place").calm).toBe(false);
  });

  it("겹치거나 빠진 글을 알린다", () => {
    const slots = poster().filter((one) => one.slot !== "place");
    slots[1] = slot("dates", { y: 300, size: 90 });
    const { notes } = lay(slots);
    expect(notes.some((note) => note.includes("겹친다"))).toBe(true);
    expect(notes).toContain("place이 빠졌다.");
    expect(layOut("poster", slots, { ...FACTS, place: "" }, "", PALETTE, measure, dark).notes).not.toContain("place이 빠졌다.");
  });

  it("세로로 쌓은 글자는 아래로 자란다", () => {
    const title = find(lay(poster({ vertical: true, x: 500, y: 100, size: 150 })), "title");
    expect(title.box.x1 - title.box.x0).toBeCloseTo(150);
    expect(title.box.y1).toBeGreaterThan(550);
    expect(overlap({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 5, y0: 0, x1: 25, y1: 10 })).toBeCloseTo(0.5);
  });
});
