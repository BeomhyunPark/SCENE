import { describe, expect, it } from "vitest";
import { shortcutChoices } from "./operatorMenu";
import { EVENT_FEATURES } from "../api/eventFeatures";

const HREF = "/events/e1";

describe("event home shortcut choices (#1118)", () => {
  it("lists the event menu without 홈, with 명찰 after 참가 현황", () => {
    const choices = shortcutChoices({ eventName: "수련회", eventHref: HREF }, HREF);
    expect(choices.map((choice) => choice.label)).toEqual([
      "알림",
      "준비 업무",
      "참가 현황",
      "명찰",
      "현장 운영",
      "식수 현황",
      "조 편성",
      "숙소",
      "차량",
      "일정표",
      "공지",
      "운영 멤버",
      "기능 더하기",
      "기록",
      "설정",
    ]);
    const participants = choices.find((choice) => choice.key === "participants")!;
    const nameTags = choices.find((choice) => choice.key === "nameTags")!;
    expect(nameTags.to).toBe(`${HREF}/participants/name-tags`);
    expect(nameTags.icon).not.toBe(participants.icon);
  });

  it("drops menus of features that are off", () => {
    const features = new Set(EVENT_FEATURES.filter((feature) => feature !== "meals" && feature !== "checkin"));
    const keys = shortcutChoices({ eventName: "수련회", eventHref: HREF, features }, HREF).map((choice) => choice.key);
    expect(keys).not.toContain("meals");
    expect(keys).not.toContain("field");
    expect(keys).toContain("nameTags");
  });

  it("offers nothing outside an event", () => {
    expect(shortcutChoices({}, "/events")).toEqual([]);
  });
});
