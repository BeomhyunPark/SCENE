import { describe, expect, it } from "vitest";
import { keystrokes, searchZonePlaces } from "./zoneSearch";
import { POPULAR_ZONES, ZONE_PLACES, zonePlace } from "./zonePlaces";

const first = (typed: string) => searchZonePlaces(typed)[0]?.label;

describe("zone places (#1415)", () => {
  it("has every country, one place per clock, and the places the old list had", () => {
    expect(new Set(ZONE_PLACES.map((place) => place.country)).size).toBeGreaterThan(240);
    expect(new Set(ZONE_PLACES.map((place) => place.zone)).size).toBe(ZONE_PLACES.length);
    for (const zone of POPULAR_ZONES) expect(zonePlace(zone), zone).not.toBeNull();
    // A zone kept under another place's clock still finds its country.
    expect(zonePlace("America/Detroit")?.label).toBe("미국 동부·뉴욕");
  });

  it("every place is a zone this browser knows", () => {
    for (const place of ZONE_PLACES) {
      expect(() => new Intl.DateTimeFormat("en-US", { timeZone: place.zone }), place.zone).not.toThrow();
    }
  });
});

describe("searching places however they are typed (#1415)", () => {
  it("lists the usual places before anything is typed, Seoul first", () => {
    const places = searchZonePlaces("");
    expect(places[0].zone).toBe("Asia/Seoul");
    expect(places).toHaveLength(POPULAR_ZONES.length);
  });

  it("finds a country by name, half typed, by first consonants or with a slip", () => {
    expect(first("캄보디아")).toBe("캄보디아");
    expect(first("캄보ㄷ")).toBe("캄보디아");
    expect(first("ㅋㅂㄷㅇ")).toBe("캄보디아");
    expect(first("캄보디어")).toBe("캄보디아");
    expect(first("에티")).toBe("에티오피아");
    expect(first("에디오피아")).toBe("에티오피아");
    expect(first("이디오피아")).toBe("에티오피아");
    expect(first("마다카스카르")).toBe("마다가스카르");
    expect(first("동 티모르")).toBe("동티모르");
  });

  it("finds Korean typed with the keyboard left in English, and English names", () => {
    expect(keystrokes("캄보디아")).toBe("zkaqheldk");
    expect(first("zkaqheldk")).toBe("캄보디아");
    expect(first("dlehspdldk")).toBe("인도네시아 자카르타·자바");
    expect(first("cambodia")).toBe("캄보디아");
    expect(first("ethopia")).toBe("에티오피아");
    expect(first("Peru")).toBe("페루");
  });

  it("finds old names and cities", () => {
    expect(first("터키")).toBe("튀르키예");
    expect(first("버마")).toBe("미얀마");
    expect(first("스와질랜드")).toBe("에스와티니");
    expect(first("프놈펜")).toBe("캄보디아");
    expect(first("시카고")).toBe("미국 중부·시카고");
    expect(first("텍사스")).toBe("미국 중부·시카고");
    expect(first("블라디")).toBe("러시아 블라디보스토크");
    expect(first("상파울로")).toBe("브라질 상파울루·리우");
    expect(first("연길")).toBe("중국 베이징·상하이");
    expect(first("LA")).toBe("미국 서부·LA");
  });

  it("lists every clock of a big country, the main one first", () => {
    const us = searchZonePlaces("미국").map((place) => place.label);
    expect(us[0]).toBe("미국 동부·뉴욕");
    expect(us).toEqual(expect.arrayContaining(["미국 중부·시카고", "미국 서부·LA", "미국 하와이"]));
    expect(first("러시아")).toBe("러시아 모스크바·상트페테르부르크");
  });

  it("does not pad a short search with lookalikes", () => {
    expect(searchZonePlaces("페루").map((place) => place.label)).toEqual(["페루"]);
    expect(searchZonePlaces("발리").map((place) => place.label)).toEqual(["인도네시아 발리·술라웨시"]);
    expect(searchZonePlaces("qqqqqqqq")).toEqual([]);
  });
});
