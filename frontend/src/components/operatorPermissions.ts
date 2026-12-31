/**
 * Permission keys the event OWNER can turn on or off for one operator (DEC-079). Only the keys of the
 * features this event has on are shown, in plain words. Other keys keep their stored overrides untouched.
 * EVENT_READ (never removable) and the owner-only EVENT_LIFECYCLE and EVENT_USER_MANAGE are not
 * in the list; the server rejects them with 422 (DEC-029, DEC-031).
 */
import type { EventFeature } from "../api/eventFeatures";

/** `feature`: shown only while the event has that feature on, like 회비 (DEC-132). */
export type PermissionItem = { key: string; label: string; hint: string; feature?: EventFeature };
export type PermissionGroup = { title: string; items: PermissionItem[] };

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    title: "참가자",
    items: [
      // #1033, #1051: the 참가 현황 table, the detail, name tags and print sheets; STAFF gets it only here.
      { key: "PARTICIPANT_READ", label: "참가자 명단 보기", hint: "참가 현황에서 신청자 명단을 볼 수 있어요" },
      { key: "PARTICIPANT_CONTACT_READ", label: "연락처 보기", hint: "신청 상세에서 전화번호를 볼 수 있어요" },
      { key: "PARTICIPANT_WRITE", label: "참가자 정보 수정", hint: "운영 메모를 쓰고 참가자 정보를 고쳐요" },
      { key: "DATA_EXPORT", label: "명단 다운로드", hint: "신청자 명단을 엑셀로 다운로드해요" },
    ],
  },
  {
    title: "현장 운영",
    items: [
      { key: "GROUP_WRITE", label: `조 편성`, hint: `편성판에서 조를 짜고 공개해요`, feature: "groups" },
      // DEC-125: OWNER only by default; another operator gets it only when the OWNER turns it on here.
      { key: "GROUP_SEPARATION_MANAGE", label: `같은 조 피하기`, hint: `자동 편성 때 서로 다른 조에 배정할 두 사람을 정해요`, feature: "groups" },
      { key: "ROOM_WRITE", label: "숙소 배정", hint: "숙소 화면에서 방을 만들고 배정·공개해요", feature: "rooms" },
      { key: "RIDE_WRITE", label: "차량 배정", hint: "차량 화면에서 차량을 만들고 배정·공개해요", feature: "rides" },
      { key: "CHECKIN_WRITE", label: "체크인", hint: "현장에서 도착을 확인해요", feature: "checkin" },
      { key: "TASK_WRITE", label: "할 일", hint: "할 일을 만들고 고쳐요", feature: "tasks" },
    ],
  },
  {
    title: "안내",
    items: [
      { key: "SCHEDULE_WRITE", label: "일정 쓰기", hint: "일정표에서 일정을 만들고 고쳐 공개해요" },
      { key: "NOTICE_WRITE", label: "공지 쓰기", hint: "공지를 쓰고 올리고 보관해요" },
    ],
  },
  {
    title: "행사 설정",
    items: [
      { key: "FORM_WRITE", label: "신청서 고치기", hint: "신청서 질문과 설정을 고쳐요" },
      { key: "EVENT_UPDATE", label: "행사 정보 고치기", hint: "행사 이름·기간·장소와 회고를 고쳐요" },
    ],
  },
];

/**
 * What each role does by default, in one line (DEC-079 Follow-up 2026-11-20), naming only features the
 * event has on. MANAGER has every key but the OWNER-only ones and the grant-only 같은 조 피하기 (DEC-125);
 * STAFF checks in and reads. The editor itself draws from the server's roleDefaults, so this text is
 * only the summary shown where a role is picked. Pass it through useSay(): 조 reads as the event's word.
 */
export function roleSummary(role: "MANAGER" | "STAFF", features: ReadonlySet<EventFeature>): string {
  if (role === "STAFF") return features.has("checkin") ? "체크인과 보기만 할 수 있어요" : "보기만 할 수 있어요";
  return features.has("groups")
    ? "행사 시작·종료, 운영 멤버 관리, 같은 조 피하기만 빼고 모두 할 수 있어요"
    : "행사 시작·종료와 운영 멤버 관리만 빼고 모두 할 수 있어요";
}

/** The editor's groups for this event: items of features that are off left out, 회비 only with 회비 on. */
export function permissionGroups(features: ReadonlySet<EventFeature>): PermissionGroup[] {
  const money = moneyPermissionGroup(features);
  const all = money ? [...PERMISSION_GROUPS, money] : PERMISSION_GROUPS;
  return all
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.feature || features.has(item.feature)) }))
    .filter((group) => group.items.length > 0);
}

/**
 * 회비 (DEC-132): shown in the editor only while the event has the 회비 feature on. MANAGER has both by default,
 * STAFF neither. Who paid is money, so 회비 보기 is its own key and not part of 참가자 정보.
 */
export const FEE_PERMISSION_GROUP: PermissionGroup = {
  title: "회비",
  items: [
    { key: "FINANCE_READ", label: "회비 보기", hint: "회비 화면에서 누가 입금했는지 볼 수 있어요" },
    { key: "FINANCE_WRITE", label: "입금 확인", hint: "회비를 정하고 입금 확인을 해요" },
  ],
};

/**
 * 지출 (DEC-159) uses the same two keys as 회비: the person who keeps the money is given both. The words name
 * only the features the event has on.
 */
export function moneyPermissionGroup(features: ReadonlySet<EventFeature>): PermissionGroup | null {
  const fees = features.has("fees");
  const expenses = features.has("expenses");
  if (!fees && !expenses) return null;
  if (!expenses) return FEE_PERMISSION_GROUP;
  if (!fees)
    return {
      title: "지출",
      items: [
        { key: "FINANCE_READ", label: "지출 보기", hint: "영수증과 정산표를 볼 수 있어요" },
        { key: "FINANCE_WRITE", label: "영수증 올리기", hint: "영수증을 올리고 고쳐요" },
      ],
    };
  return {
    title: "회비·지출",
    items: [
      { key: "FINANCE_READ", label: "회비·지출 보기", hint: "누가 입금했는지와 영수증, 정산표를 볼 수 있어요" },
      { key: "FINANCE_WRITE", label: "입금 확인·영수증 올리기", hint: "입금을 확인하고 영수증을 올려요" },
    ],
  };
}

// 회비 keys stay out: on an event without 회비 the editor does not show them, so they never read as 조정됨.
export const EDITABLE_KEYS = PERMISSION_GROUPS.flatMap((group) => group.items.map((item) => item.key));

export type PermissionSource = "default" | "granted" | "revoked" | "none";

export type PermissionState = {
  roleDefaults: string[];
  overrides: { grants: string[]; revokes: string[] };
};

/** Whether the key is on for this person, given the role defaults and their personal overrides. */
export function isOn(state: PermissionState, key: string): boolean {
  if (state.overrides.revokes.includes(key)) return false;
  return state.roleDefaults.includes(key) || state.overrides.grants.includes(key);
}

/** Where the key's current value comes from: the role default, a personal grant or revoke, or nothing. */
export function sourceOf(state: PermissionState, key: string): PermissionSource {
  const byDefault = state.roleDefaults.includes(key);
  if (byDefault) return state.overrides.revokes.includes(key) ? "revoked" : "default";
  return state.overrides.grants.includes(key) ? "granted" : "none";
}

export function sourceLabel(source: PermissionSource): string {
  if (source === "default") return "역할 기본";
  if (source === "granted") return "개별로 더함";
  if (source === "revoked") return "개별로 뺌";
  return "";
}

/**
 * The PUT body after turning `key` on or off. A key the role already has is never granted, a key
 * it does not have is never revoked, and overrides of keys outside the list stay as stored.
 */
export function toggled(state: PermissionState, key: string, on: boolean): PermissionState["overrides"] {
  const byDefault = state.roleDefaults.includes(key);
  const grants = state.overrides.grants.filter((item) => item !== key);
  const revokes = state.overrides.revokes.filter((item) => item !== key);
  if (on && !byDefault) grants.push(key);
  if (!on && byDefault) revokes.push(key);
  return { grants: grants.sort(), revokes: revokes.sort() };
}

/**
 * What a role can do, in a word or two, for the 권한 column of the member list (#1111). The full
 * picture lives in the permission editor behind the row's "⋯" menu.
 */
export const ROLE_PERMISSION_LABEL: Record<"OWNER" | "MANAGER" | "STAFF", string> = {
  OWNER: "모든 권한",
  MANAGER: "운영 권한",
  STAFF: "체크인·보기",
};

/** 팀 (#1273): a team STAFF starts with these overrides, so they are the team's default, not an adjustment. */
export const TEAM_OVERRIDES: PermissionState["overrides"] = { grants: ["TASK_WRITE"], revokes: ["CHECKIN_WRITE"] };
export const TEAM_PERMISSION_LABEL = "할 일·보기";

/**
 * Whether the person has a personal grant or revoke on a listed key (shown as "· 조정됨"). With
 * `features`, only keys the editor shows for this event count, so a hidden key never reads as 조정됨.
 */
export function isAdjusted(state: PermissionState, features?: ReadonlySet<EventFeature>): boolean {
  const keys = features
    ? permissionGroups(features).flatMap((group) => group.items.map((item) => item.key)).filter((key) => EDITABLE_KEYS.includes(key))
    : EDITABLE_KEYS;
  return keys.some((key) => {
    const source = sourceOf(state, key);
    return source === "granted" || source === "revoked";
  });
}

/** Same overrides, order ignored. */
export function sameOverrides(left: PermissionState["overrides"], right: PermissionState["overrides"]): boolean {
  const key = (value: PermissionState["overrides"]) =>
    `${[...value.grants].sort().join(",")}|${[...value.revokes].sort().join(",")}`;
  return key(left) === key(right);
}
