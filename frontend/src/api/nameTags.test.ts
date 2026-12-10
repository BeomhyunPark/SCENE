import { describe, expect, it } from "vitest";
import { parseNameTags } from "./nameTags";

const ok = {
  groupsPublishedAt: null,
  groups: [],
  items: [{ participantId: "p1", name: "김", cohort: null, group: null, role: null }],
};

describe("parseNameTags", () => {
  it("reads the answer, keeping missing 또래, 조 and 역할 as null", () => {
    const tags = parseNameTags(ok);
    expect(tags.items[0]).toEqual({ participantId: "p1", name: "김", cohort: null, group: null, role: null });
  });

  it("reads 조장 and 부조장 and ignores any other role", () => {
    const group = { groupId: "g", name: "11조" };
    expect(parseNameTags({ ...ok, items: [{ ...ok.items[0], group, role: "LEADER" }] }).items[0].role).toBe("LEADER");
    expect(parseNameTags({ ...ok, items: [{ ...ok.items[0], group, role: "DEPUTY" }] }).items[0].role).toBe("DEPUTY");
    expect(parseNameTags({ ...ok, items: [{ ...ok.items[0], role: "BOSS" }] }).items[0].role).toBeNull();
  });

  it("rejects a bad list", () => {
    expect(() => parseNameTags({ ...ok, items: [{ ...ok.items[0], name: 3 }] })).toThrow();
    expect(() => parseNameTags({ ...ok, items: "x" })).toThrow();
    expect(() => parseNameTags(null)).toThrow();
  });
});
