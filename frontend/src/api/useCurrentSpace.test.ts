import { describe, expect, it } from "vitest";
import type { SpaceListItem } from "./spaces";
import { pickSpace } from "./useCurrentSpace";

// Name order, as the server lists them: an organization the operator was invited to comes first.
const invited: SpaceListItem = { spaceId: "a", name: "가나 교회", role: "MEMBER" };
const own: SpaceListItem = { spaceId: "b", name: "다라 교회", role: "OWNER" };
const admin: SpaceListItem = { spaceId: "c", name: "마바 교회", role: "ADMIN" };

describe("pickSpace (#688)", () => {
  it("opens the organization the operator owns when none was picked in this browser", () => {
    expect(pickSpace([invited, own, admin], null)).toBe(own);
  });

  it("keeps the organization picked in the menu", () => {
    expect(pickSpace([invited, own, admin], "a")).toBe(invited);
  });

  it("falls back to the owned one when the picked organization was left", () => {
    expect(pickSpace([invited, own], "gone")).toBe(own);
  });

  it("opens the first in name order when the operator owns none", () => {
    expect(pickSpace([invited, admin], null)).toBe(invited);
  });

  it("is undefined before the list arrives or when it is empty", () => {
    expect(pickSpace(undefined, null)).toBeUndefined();
    expect(pickSpace([], "a")).toBeUndefined();
  });
});
