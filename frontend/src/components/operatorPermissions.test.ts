import { describe, expect, it } from "vitest";
import type { EventFeature } from "../api/eventFeatures";
import {
  EDITABLE_KEYS,
  PERMISSION_GROUPS,
  isAdjusted,
  isOn,
  permissionGroups,
  roleSummary,
  sameOverrides,
  sourceOf,
  toggled,
} from "./operatorPermissions";

const STAFF = { roleDefaults: ["CHECKIN_WRITE", "EVENT_READ"], overrides: { grants: [], revokes: [] } };

describe("operator permission editing (DEC-079)", () => {
  it("never lists EVENT_READ or the owner-only keys", () => {
    expect(EDITABLE_KEYS).not.toContain("EVENT_READ");
    expect(EDITABLE_KEYS).not.toContain("EVENT_LIFECYCLE");
    expect(EDITABLE_KEYS).not.toContain("EVENT_USER_MANAGE");
    expect(EDITABLE_KEYS).toContain("GROUP_WRITE");
    expect(new Set(EDITABLE_KEYS).size).toBe(EDITABLE_KEYS.length);
  });

  it("describes schedule and notice permissions as features that already exist (#538)", () => {
    const hints = PERMISSION_GROUPS.flatMap((group) => group.items);
    const hintOf = (key: string) => hints.find((item) => item.key === key)?.hint;
    expect(hintOf("SCHEDULE_WRITE")).toBe("일정표에서 일정을 만들고 고쳐 공개해요");
    expect(hintOf("NOTICE_WRITE")).toBe("공지를 쓰고 올리고 보관해요");
    for (const item of hints) expect(item.hint).not.toContain("열리면");
  });

  it("lets the OWNER grant 같은 조 피하기 to a MANAGER, who does not have it by default (DEC-125)", () => {
    expect(EDITABLE_KEYS).toContain("GROUP_SEPARATION_MANAGE");
    const manager = { roleDefaults: ["EVENT_READ", "GROUP_WRITE"], overrides: { grants: [], revokes: [] } };
    expect(isOn(manager, "GROUP_SEPARATION_MANAGE")).toBe(false);
    expect(toggled(manager, "GROUP_SEPARATION_MANAGE", true)).toEqual({ grants: ["GROUP_SEPARATION_MANAGE"], revokes: [] });
  });

  it("grants a key the role lacks and revokes a role default", () => {
    expect(toggled(STAFF, "GROUP_WRITE", true)).toEqual({ grants: ["GROUP_WRITE"], revokes: [] });
    expect(toggled(STAFF, "CHECKIN_WRITE", false)).toEqual({ grants: [], revokes: ["CHECKIN_WRITE"] });
  });

  it("turning a key back clears the override instead of adding the opposite one", () => {
    const granted = { ...STAFF, overrides: { grants: ["GROUP_WRITE"], revokes: [] } };
    expect(toggled(granted, "GROUP_WRITE", false)).toEqual({ grants: [], revokes: [] });
    const revoked = { ...STAFF, overrides: { grants: [], revokes: ["CHECKIN_WRITE"] } };
    expect(toggled(revoked, "CHECKIN_WRITE", true)).toEqual({ grants: [], revokes: [] });
  });

  it("keeps overrides of keys outside the list", () => {
    const other = { ...STAFF, overrides: { grants: ["FINANCE_READ"], revokes: [] } };
    expect(toggled(other, "DATA_EXPORT", true)).toEqual({ grants: ["DATA_EXPORT", "FINANCE_READ"], revokes: [] });
  });

  it("tells the role default apart from personal changes", () => {
    const state = { ...STAFF, overrides: { grants: ["GROUP_WRITE"], revokes: ["CHECKIN_WRITE"] } };
    expect(sourceOf(state, "GROUP_WRITE")).toBe("granted");
    expect(sourceOf(state, "CHECKIN_WRITE")).toBe("revoked");
    expect(sourceOf(STAFF, "CHECKIN_WRITE")).toBe("default");
    expect(sourceOf(STAFF, "DATA_EXPORT")).toBe("none");
    expect(isOn(state, "GROUP_WRITE")).toBe(true);
    expect(isOn(state, "CHECKIN_WRITE")).toBe(false);
    expect(isAdjusted(state)).toBe(true);
    expect(isAdjusted(STAFF)).toBe(false);
    // An override on a key outside the editor's list is not shown as 조정됨.
    expect(isAdjusted({ ...STAFF, overrides: { grants: ["FINANCE_READ"], revokes: [] } })).toBe(false);
  });

  it("compares overrides without order", () => {
    expect(sameOverrides({ grants: ["A", "B"], revokes: [] }, { grants: ["B", "A"], revokes: [] })).toBe(true);
    expect(sameOverrides({ grants: ["A"], revokes: [] }, { grants: [], revokes: ["A"] })).toBe(false);
  });
});

describe("permissions follow the event's features", () => {
  const keysOf = (features: string[]) =>
    permissionGroups(new Set(features) as ReadonlySet<EventFeature>).flatMap((group) => group.items.map((item) => item.key));

  it("lists only the keys of features the event has on", () => {
    const keys = keysOf(["tasks"]);
    expect(keys).toContain("TASK_WRITE");
    expect(keys).toContain("NOTICE_WRITE");
    for (const key of ["GROUP_WRITE", "GROUP_SEPARATION_MANAGE", "ROOM_WRITE", "RIDE_WRITE", "CHECKIN_WRITE", "FINANCE_READ"])
      expect(keys).not.toContain(key);
    expect(keysOf(["groups", "fees"])).toEqual(expect.arrayContaining(["GROUP_WRITE", "GROUP_SEPARATION_MANAGE", "FINANCE_READ"]));
  });

  it("names 같은 조 피하기 and 체크인 in the role lines only when their feature is on", () => {
    const none = new Set<EventFeature>();
    expect(roleSummary("MANAGER", none)).toBe("행사 시작·종료와 운영 멤버 관리만 빼고 모두 할 수 있어요");
    expect(roleSummary("STAFF", none)).toBe("보기만 할 수 있어요");
    const on = new Set<EventFeature>(["groups", "checkin"]);
    expect(roleSummary("MANAGER", on)).toContain("같은 조 피하기");
    expect(roleSummary("STAFF", on)).toBe("체크인과 보기만 할 수 있어요");
  });

  it("does not read a hidden key's override as 조정됨", () => {
    const staff = { ...STAFF, overrides: { grants: ["ROOM_WRITE"], revokes: [] } };
    expect(isAdjusted(staff)).toBe(true);
    expect(isAdjusted(staff, new Set<EventFeature>(["checkin"]))).toBe(false);
  });
});

describe("지출 (DEC-159)", () => {
  it("names the money keys by the features that are on", async () => {
    const { moneyPermissionGroup } = await import("./operatorPermissions");
    expect(moneyPermissionGroup(new Set())).toBeNull();
    expect(moneyPermissionGroup(new Set(["fees"]))?.title).toBe("회비");
    expect(moneyPermissionGroup(new Set(["expenses"]))?.items.map((item) => item.label)).toEqual(["지출 보기", "영수증 올리기"]);
    expect(moneyPermissionGroup(new Set(["fees", "expenses"]))?.title).toBe("회비·지출");
  });
});
