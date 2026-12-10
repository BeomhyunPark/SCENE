import { describe, expect, it } from "vitest";
import { parseNameTags } from "./nameTags";

const ok = {
  groupsPublishedAt: null,
  roomsPublishedAt: null,
  groups: [],
  items: [{ participantId: "p1", name: "김", cohort: null, group: null, room: null, code: "SCENE-CI1.x" }],
};

describe("parseNameTags", () => {
  it("reads the answer, keeping missing 또래, 조 and 방 as null", () => {
    const tags = parseNameTags(ok);
    expect(tags.items[0]).toEqual({ participantId: "p1", name: "김", cohort: null, group: null, room: null, code: "SCENE-CI1.x" });
  });

  it("rejects an answer without a QR value or with a bad list", () => {
    expect(() => parseNameTags({ ...ok, items: [{ ...ok.items[0], code: undefined }] })).toThrow();
    expect(() => parseNameTags({ ...ok, items: "x" })).toThrow();
    expect(() => parseNameTags(null)).toThrow();
  });
});
