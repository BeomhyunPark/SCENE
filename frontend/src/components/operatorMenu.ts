import calendarStar from "../assets/event-nav/calendar-star.svg";
import house from "../assets/event-nav/house.svg";
import bell from "../assets/event-nav/bell.svg";
import forkKnife from "../assets/event-nav/fork-knife.svg";
import clipboard from "../assets/event-nav/clipboard.svg";
import envelope from "../assets/event-nav/envelope.svg";
import megaphone from "../assets/event-nav/megaphone.svg";
import calendar from "../assets/event-nav/calendar.svg";
import userCheck from "../assets/event-nav/user-check.svg";
import people from "../assets/event-nav/users-three.svg";
import address from "../assets/event-nav/address.svg";
import userGear from "../assets/event-nav/user-gear.svg";
import buildings from "../assets/event-nav/buildings.svg";
import puzzle from "../assets/event-nav/puzzle-piece.svg";
import squares from "../assets/event-nav/squares.svg";
import gear from "../assets/event-nav/gear.svg";
import bed from "../assets/event-nav/bed.svg";
import bus from "../assets/event-nav/bus.svg";
import clockCounter from "../assets/event-nav/clock-counter.svg";
import wallet from "../assets/event-nav/wallet.svg";
import chatCircle from "../assets/event-nav/chat-circle.svg";
import palette from "../assets/event-nav/palette.svg";
import receipt from "../assets/event-nav/receipt.svg";
// 명찰 (#1118) is not a menu, so its own icon: a tag on a lanyard, apart from 참가 현황.
import nameTag from "../assets/event-nav/name-tag.svg";
import { onByDefault, type EventFeature } from "../api/eventFeatures";
import { plain, type Say } from "../api/eventWords";

export function matchesPath(pathname: string, href?: string): boolean {
  if (!href) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Organization sidebar: organization menus only (#376). Event operation menus (준비 업무, 현장 운영,
 * 참가 현황, 운영자) live inside an event.
 *
 * `pending: true` hides a menu whose screen is not built yet (#495, 2026-11-25): it would only open the
 * "준비 중" page. Its address and that page stay, so a typed or saved address still explains itself.
 * Delete the flag to show the menu again once its screen exists.
 */
const primary = [
  { key: "events" as const, label: "행사", icon: calendarStar, to: "/events" },
  // 조직 (#625): organization information, settings and members in one menu, split by tabs on the page.
  { key: "organization" as const, label: "조직", icon: buildings, to: "/organization" },
  { key: "history" as const, label: "기록", icon: clockCounter, to: "/history", pending: true },
  { key: "guides" as const, label: "안내", icon: envelope, to: "/guides", pending: true },
  { key: "schedule" as const, label: "일정", icon: calendar, to: "/schedule", pending: true },
];

/** Organization 알림 (#604): shown to an OWNER only, so it is not part of `primary`. */
const orgNotificationsMenu = { key: "notifications" as const, label: "알림", icon: bell, to: "/notifications" };

const system = [
  { key: "integrations" as const, label: "연동", icon: squares, to: "/integrations", pending: true },
];

/**
 * Title for a loading screen before the page knows its own (#524): an organization menu's label on its
 * exact address, otherwise empty. Event pages are titled after data still loading (the event name, its
 * menus), so they stay blank rather than flash "행사" and change.
 */
export function loadingTitle(pathname: string): string {
  return [...primary, orgNotificationsMenu, ...system].find((menu) => menu.to === pathname)?.label ?? "";
}

/** Leaves out menus marked `pending` and any section they leave empty, so no divider stands alone. */
function withoutPending(sections: MenuSection[]): MenuSection[] {
  return sections
    .map((section) => ({ ...section, items: section.items.filter((item) => !item.pending) }))
    .filter((section) => section.items.length > 0);
}

export type OperatorMenu = {
  eventName?: string;
  eventHref?: string;
  spaceName?: string;
  /** Unread notifications of this event as badge text ("3", "99+"), or null (#436). Events only. */
  notificationsBadge?: string | null;
  /**
   * The organization's own notifications (#604), outside an event. Present only for an OWNER, the
   * only role that receives them, so the menu shows 알림 for them alone; `badge` is the unread count.
   */
  orgNotifications?: { badge: string | null };
  /**
   * Features turned on for this event (#1005). Menus of a feature that is off are left out; the
   * skeleton (홈·참가 현황·일정표·공지·운영자·설정, with 알림·기록) always shows. Absent means all on.
   */
  features?: ReadonlySet<EventFeature>;
  /**
   * 팀 (#1273): the reader is in a team, so the event shows 홈·알림, the team's 준비 업무, 일정표, 공지
   * and 운영 멤버 (their team), and nothing of the 준비팀's preparation.
   */
  teamOnly?: boolean;
  /** 미배정 (#1273): the reader is not placed yet, so the event shows 홈 and 알림 only. */
  unassigned?: boolean;
  /** AI 디자인 (DEC-190): the server has the keys it needs. Absent hides 디자인. */
  design?: boolean;
  /** 차량's menu name: 차량·항공편 on a trip abroad (#1343). Absent is 차량. */
  ridesName?: string;
};

/** Stable keys let the phone bottom bar (#368) pick its shortcuts out of the same menu. */
export type MenuKey =
  | "events"
  | "notifications"
  | "organization"
  | "history"
  | "tasks"
  | "guides"
  | "schedule"
  | "field"
  | "meals"
  | "participants"
  | "operators"
  | "integrations"
  | "settings"
  | "event"
  | "groups"
  | "rooms"
  | "rides"
  | "fees"
  | "expenses"
  | "notices"
  | "questions"
  | "design"
  | "areas";

export type MenuItem = {
  key: MenuKey;
  label: string;
  icon: string;
  to?: string;
  current: boolean;
  badge?: string | null;
  /** Not built yet: left out of every menu (#495). */
  pending?: boolean;
};
export type MenuSection = { label?: string; items: MenuItem[] };

/** The operator menu for this place: the organization menus, or the menus of one event. */
export function operatorMenuSections(menu: OperatorMenu, pathname: string, t: Say = plain): MenuSection[] {
  const { eventName, eventHref, notificationsBadge = null } = menu;
  const item = (key: MenuKey, label: string, icon: string, to: string | undefined, current = matchesPath(pathname, to)) => ({
    key,
    label,
    icon,
    to,
    current,
  });
  const define = (menu: { key: MenuKey; label: string; icon: string; to: string; pending?: boolean }) => ({
    ...item(menu.key, menu.label, menu.icon, menu.to),
    pending: menu.pending,
  });
  if (!eventName) {
    const org = menu.orgNotifications;
    const [firstMenu, ...restMenus] = primary.map(define);
    const notifications = org
      ? [{ ...item("notifications", orgNotificationsMenu.label, bell, orgNotificationsMenu.to), badge: org.badge }]
      : [];
    return withoutPending([{ items: [firstMenu, ...notifications, ...restMenus] }, { items: system.map(define) }]);
  }
  // 알림 inside an event is that event's list with its unread badge (#436, DEC-080 §7.5).
  // Figma P07-01 (264:26193): the event itself (its home), 알림, 기록, 준비 업무, 공지, 일정표 on top; the
  // rest under 행사 운영; 기능 추가 and 행사 설정 (#1461: 설정 is the operator's own) at the bottom. The sidebar shows the event's name on 홈 (OperatorNav).
  const on = (feature: EventFeature) => (menu.features ? menu.features.has(feature) : onByDefault(feature));
  const optional = (feature: EventFeature, entry: MenuItem) => (on(feature) ? [entry] : []);
  const top: MenuItem[] = [item("event", "홈", house, eventHref, Boolean(eventHref) && pathname === eventHref)];
  if (eventHref) {
    top.push({ ...item("notifications", "알림", bell, `${eventHref}/notifications`), badge: notificationsBadge });
    // 기록 (I7 #280, DEC-094): this event's change history. The organization 기록 stays hidden. Not for a team.
    if (!menu.teamOnly) top.push(item("history", "기록", clockCounter, `${eventHref}/history`));
    top.push(
      ...optional("tasks", item("tasks", "할 일", clipboard, `${eventHref}/tasks`)),
      item("notices", "공지", megaphone, `${eventHref}/notices`),
      item("schedule", "일정표", calendar, `${eventHref}/schedule`),
    );
    // 질문 (DEC-157): next to 공지, the other way the event talks with its participants. Not for a team.
    if (!menu.teamOnly) top.push(...optional("questions", item("questions", "질문·답변", chatCircle, `${eventHref}/questions`)));
  }
  if (eventHref && menu.unassigned) return withoutPending([{ items: top.slice(0, 2) }]);
  const sections: MenuSection[] = [{ items: top }];
  if (eventHref && menu.teamOnly) {
    sections.push({ label: "행사 운영", items: [item("operators", "운영 멤버", userGear, `${eventHref}/operators`)] });
    return withoutPending(sections);
  }
  if (eventHref) {
    // 뼈대 메뉴 (#1005): 참가 현황·운영 멤버 always; the rest show only when that feature is on.
    sections.push({
      label: "행사 운영",
      items: [
        item("participants", "참가 현황", address, `${eventHref}/participants`),
        ...optional("checkin", item("field", "현장 운영", userCheck, `${eventHref}/field`)),
        // 식수 현황 (#454, DEC-089 §11): its own page next to 현장 운영, read on a phone before each meal.
        ...optional("meals", item("meals", "식수 현황", forkKnife, `${eventHref}/meals`)),
        ...optional("groups", item("groups", t`조 편성`, people, `${eventHref}/groups`)),
        ...optional("rooms", item("rooms", "숙소", bed, `${eventHref}/rooms`)),
        ...optional("rides", item("rides", menu.ridesName ?? "차량", bus, `${eventHref}/rides`)),
        // 회비 (DEC-132): after the vehicles.
        ...optional("fees", item("fees", "회비", wallet, `${eventHref}/fees`)),
        // 지출 (DEC-159): receipts and the 정산표, next to 회비.
        ...optional("expenses", item("expenses", "지출", receipt, `${eventHref}/expenses`)),
        // 디자인 (DEC-190): only where the server has the picture AI's key.
        ...(menu.design ? [item("design", "디자인", palette, `${eventHref}/design`)] : []),
        item("operators", "운영 멤버", userGear, `${eventHref}/operators`),
      ],
    });
  }
  sections.push({
    items: [
      // 기능 추가 (#1006): turns this event's features on and off (#1003).
      item("areas", "기능 추가", puzzle, eventHref ? `${eventHref}/features` : undefined),
      item("settings", "행사 설정", gear, eventHref ? `${eventHref}/settings` : undefined),
    ],
  });
  return withoutPending(sections);
}


/**
 * Phone bottom bar shortcuts (#368): what operators check most, picked from the same menu so labels,
 * addresses and the current page match the sidebar. Outside an event only organization menus
 * (행사 · 알림 · 조직, #376, #625; 알림 only for an OWNER, #604); inside an event 홈 · 현장 운영 · 참가
 * 현황 · 알림, with 일정표 in place of 현장 운영 when that feature is off (#1005). Inside an event 알림 is that event's list with the unread badge (#436). Everything else
 * is in 전체 메뉴.
 */
export function bottomNavItems(menu: OperatorMenu, pathname: string): MenuItem[] {
  const all = operatorMenuSections(menu, pathname).flatMap((section) => section.items);
  const pick = (keys: MenuKey[]) =>
    keys.flatMap((key) => {
      const found = all.find((item) => item.key === key && item.to);
      return found ? [found] : [];
    });
  if (!menu.eventName) return pick(["events", "notifications", "organization"]);
  // 팀 (#1273): a team's bar is its own work.
  if (menu.unassigned) return pick(["event", "notifications"]);
  if (menu.teamOnly) return pick(["event", "tasks", "schedule", "notifications"]);
  // 현장 운영 off (#1005): 일정표 takes its place, so the bar keeps four shortcuts.
  const second = all.some((item) => item.key === "field") ? "field" : "schedule";
  return pick(["event", second, "participants", "notifications"]);
}

/** What an operator can pin to the event home (#1118): an event menu, or 명찰, a screen inside 참가 현황. */
export type ShortcutKey = MenuKey | "nameTags";
export type Shortcut = { key: ShortcutKey; label: string; icon: string; to: string };

/** At most this many shortcuts on the event home (#1118). */
export const MAX_SHORTCUTS = 6;

/**
 * Event home shortcut choices (#1118): the event menu as the sidebar builds it, so names, icons and
 * addresses match and a feature that is off drops out, without 홈 itself. 명찰 (participants/name-tags)
 * is the one screen added that the menu does not list; it follows 참가 현황 with its own icon.
 */
export function shortcutChoices(menu: OperatorMenu, pathname: string): Shortcut[] {
  if (!menu.eventName || !menu.eventHref) return [];
  const eventHref = menu.eventHref;
  return operatorMenuSections(menu, pathname)
    .flatMap((section) => section.items)
    .flatMap((item): Shortcut[] => {
      if (item.key === "event" || !item.to) return [];
      const entry = { key: item.key, label: item.label, icon: item.icon, to: item.to };
      if (item.key !== "participants") return [entry];
      return [entry, { key: "nameTags", label: "명찰", icon: nameTag, to: `${eventHref}/participants/name-tags` }];
    });
}
