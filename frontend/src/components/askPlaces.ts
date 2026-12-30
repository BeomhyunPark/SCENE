import type { AskTo } from "../api/ask";

/** The path under /events/{id} and the menu's name of each screen an answer can point to; the words follow the event. */
const PLACES: Record<string, { path: string; name: string }> = {
  PARTICIPANT: { path: "participants", name: "참가 현황" },
  PARTICIPANTS: { path: "participants", name: "참가 현황" },
  FIELD: { path: "field", name: "현장 운영" },
  GROUPS: { path: "groups", name: "조 편성" },
  ROOMS: { path: "rooms", name: "숙소" },
  RIDES: { path: "rides", name: "차량" },
  FEES: { path: "fees", name: "회비" },
  EXPENSES: { path: "expenses", name: "지출" },
  TASK: { path: "tasks", name: "할 일" },
  TASKS: { path: "tasks", name: "할 일" },
  SCHEDULE: { path: "schedule", name: "일정표" },
  NOTICE: { path: "notices", name: "공지" },
  NOTICES: { path: "notices", name: "공지" },
  QUESTIONS: { path: "questions", name: "질문·답변" },
  SETTINGS: { path: "settings", name: "행사 설정" },
};

/** Null for a screen a newer server knows and this one does not. */
export function askPlace(eventId: string, to: AskTo | null): { href: string; name: string } | null {
  const place = to ? PLACES[to.screen] : undefined;
  if (!to || !place) return null;
  return { href: `/events/${eventId}/${place.path}${to.id ? `/${to.id}` : ""}`, name: place.name };
}
