import { http, HttpResponse } from "msw";
import type { NextStep, NextStepAction } from "../../api/nextSteps";
import type { EventFeature } from "../../api/eventFeatures";
import { applicationSummary } from "../applicationSummary";
import { readSummary } from "../checkInStore";
import { checkClosesOn } from "../attendanceCheckStore";
import { csrfMatches } from "../csrf";
import { eventFormDetail, requireEventRead } from "../formStore";
import { eventById } from "../operatorStore";
import { problem } from "../problem";
import { readRetrospective } from "../retrospectiveStore";
import { readScheduleBoard } from "../scheduleStore";
import { pendingInvitations } from "../invitationStore";
import { listOperatorNotices } from "../noticeStore";
import { eventOperatorIds, eventRoleOf, tasksFor, teamOfOperator } from "../taskStore";
import { featuresOf } from "./events";
import { currentOperator } from "./session";

/**
 * Shaped like NextStepController (DEC-122, #1076), with a short form of NextSteps' rule table so the
 * home can be seen and clicked in the mock: lifecycle, dates, form, schedule, applicants and features.
 * Boards (조·숙소·차량 미배정), the survey and privacy reads are left out. Steps in a feature that is off go
 * to the event Owner only, like the server. The backend tests are the source of truth.
 */
const ACTION_FEATURE: Partial<Record<NextStepAction, EventFeature>> = {
  CHECK_IN: "checkin",
  ASSIGN_GROUPS: "groups",
  ASSIGN_ROOMS: "rooms",
  MEAL_COUNTS: "meals",
  WRITE_RETROSPECTIVE: "wrapup",
};
const OWNER_ONLY = new Set<NextStepAction>(["START_EVENT", "END_EVENT", "CLEAN_UP_PRIVACY", "INVITE_OPERATORS"]);

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

function seoulToday(now = Date.now()): string {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}

function candidates(eventId: string, actorId: string): NextStep[] {
  const event = eventById(eventId)!;
  const on = new Set(featuresOf(eventId));
  const owner = eventRoleOf(eventId, actorId) === "OWNER";
  const steps: NextStep[] = [];
  const add = (action: NextStepAction, count: number | null) => {
    const feature = ACTION_FEATURE[action];
    const off = feature !== undefined && !on.has(feature);
    if ((off || OWNER_ONLY.has(action)) && !owner) return;
    if (steps.some((step) => step.action === action)) return;
    // One line per feature that is off (사용자 결정 2026-12-11): the first in order offers it.
    if (off && steps.some((step) => step.feature === feature)) return;
    steps.push({ action, count, feature: off ? feature : null });
  };
  const today = seoulToday();
  const start = event.startDate ?? null;
  const last = event.endDate ?? start;
  const total = applicationSummary(eventId).total;
  const taskSteps = () => {
    // #1187: open tasks past due, else due within 3 days: the actor's own, or nobody's.
    if (on.has("tasks")) {
      const listed = tasksFor(eventId, actorId);
      if (Array.isArray(listed)) {
        const writes = eventRoleOf(eventId, actorId) !== "STAFF";
        const open = listed.filter(
          (task) =>
            (task.status === "TODO" || task.status === "DOING") &&
            task.dueDate !== null &&
            task.dueDate <= addDays(today, 3) &&
            (task.assignees.some((assignee) => assignee.userId === actorId) || (writes && task.assignees.length === 0)),
        );
        const overdue = open.filter((task) => task.dueDate! < today).length;
        if (overdue > 0) add("TASKS_OVERDUE", overdue);
        else if (open.length > 0) add("TASKS_DUE", open.length);
      }
    }
  };
  // 팀 (#1273): a team STAFF gets their team's task lines only, as NextSteps.teamOnly.
  if (teamOfOperator(eventId, actorId) !== null) {
    if (event.lifecycleStatus !== "ARCHIVED") taskSteps();
    return steps;
  }
  if (event.lifecycleStatus === "DRAFT") {
    if (start && today >= start && last && today <= last) add("START_EVENT", null);
    if (start && last && today > last) add("END_EVENT", null);
    if (!start || !event.place) add("EVENT_INFO", null);
    taskSteps();
    const form = eventFormDetail(eventId);
    if (total === 0 && !form) add("SET_UP_FORM", null);
    else if (total === 0 && form && !form.acceptingApplications) add("OPEN_REGISTRATION", null);
    else if (total === 0 && form && form.acceptingApplications) add("SHARE_ADDRESS", null);
    const board = readScheduleBoard(eventId, actorId) as {
      items?: unknown[];
      publication: { hasUnpublishedChanges: boolean; pendingChanges: { added: number; changed: number; removed: number } };
    };
    if (board.items) {
      const pending = board.publication.pendingChanges;
      const unpublished = pending.added + pending.changed + pending.removed;
      if (board.items.length === 0) add("ADD_SCHEDULE", null);
      else if (board.publication.hasUnpublishedChanges && unpublished > 0) add("PUBLISH_SCHEDULE", unpublished);
    }
    // #1187: the owner preparing alone, with no invitation waiting.
    const pending = pendingInvitations(eventId, actorId);
    if (eventOperatorIds(eventId).length <= 1 && Array.isArray(pending) && pending.length === 0) {
      add("INVITE_OPERATORS", null);
    }
    // DEC-180: the last 7 days before the start, until the check begins.
    if (total > 0 && start && today < start && today >= addDays(start, -7) && checkClosesOn(eventId) === null) add("CHECK_ATTENDANCE", total);
    if (total > 0) {
      if (!on.has("groups")) add("ASSIGN_GROUPS", total);
      const summary = applicationSummary(eventId);
      if (!on.has("rooms") && summary.lodging) add("ASSIGN_ROOMS", total);
      // #1187: in the last 7 days before the start, no notice to everyone published since.
      if (start && today < start && today >= addDays(start, -7)) {
        const listed = listOperatorNotices(eventId, actorId, new URLSearchParams("status=PUBLISHED&audience=ALL&limit=50"));
        const since = Date.parse(`${addDays(start, -7)}T00:00:00+09:00`);
        const items = "items" in listed ? (listed.items as { publishedAt: string | null }[]) : null;
        if (items && !items.some((notice) => notice.publishedAt !== null && Date.parse(notice.publishedAt) >= since)) {
          add("SEND_NOTICE", total);
        }
      }
      if (!on.has("meals") && summary.meals) add("MEAL_COUNTS", total);
    }
    // 현장 준비 comes after what participants see (사용자 결정 2026-12-11).
    if (!on.has("checkin") && start && total > 0) {
      const days = (Date.parse(start) - Date.parse(today)) / 86_400_000;
      if (days >= 0 && days <= 7) add("CHECK_IN", total);
    }
    // 명찰 needs design and print time: from 14 days before up to the day before (사용자 결정 2026-12-11).
    if (start && total > 0) {
      const days = (Date.parse(start) - Date.parse(today)) / 86_400_000;
      if (days >= 1 && days <= 14) add("PRINT_NAME_TAGS", total);
    }
  } else if (event.lifecycleStatus === "ACTIVE") {
    if (start && last && today > last) add("END_EVENT", null);
    else if (on.has("checkin")) {
      const summary = readSummary(eventId, actorId);
      if ("notCheckedIn" in summary) {
        const absent = summary.notCheckedIn - (summary.arrival?.coming ?? 0);
        if (absent > 0 && summary.dateBlock === null) add("CHECK_IN", absent);
      }
    } else if (total > 0) add("CHECK_IN", total);
  } else if (event.lifecycleStatus === "ENDED") {
    const retrospective = readRetrospective(eventId, actorId);
    const retroLeft = "text" in retrospective && retrospective.text.trim().length === 0;
    if (retroLeft) add("WRITE_RETROSPECTIVE", null);
    // With 설문·회고 on, 개인정보 지우기 waits until the retrospective is written (the mock has no survey here).
    if (total > 0 && !(on.has("wrapup") && retroLeft)) add("CLEAN_UP_PRIVACY", total);
  }
  return steps;
}

export const nextStepHandlers = [
  http.get("/api/v1/operator/events/:eventId/next-steps", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code);
    const event = eventById(eventId)!;
    return HttpResponse.json(
      {
        eventStatus: event.lifecycleStatus,
        askAvailable: true,
        askAllowed: eventRoleOf(eventId, operator.userId) === "OWNER",
        steps: candidates(eventId, operator.userId).slice(0, 3),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }),
  // The mock calls no AI: it puts the last candidate first, with a fixed reason per line.
  http.post("/api/v1/operator/events/:eventId/next-steps/ask", ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code);
    if (eventRoleOf(eventId, operator.userId) !== "OWNER") return problem(403, "FORBIDDEN");
    const steps = [...candidates(eventId, operator.userId)].reverse().slice(0, 3);
    return HttpResponse.json({
      steps: steps.map((step, index) => ({ ...step, reason: MOCK_REASONS[index % MOCK_REASONS.length] })),
    });
  }),
];

export const MOCK_REASONS = [
  "참가자가 미리 알아야 해서 먼저 해 두면 좋아요",
  "인원이 정해진 뒤에 하면 다시 고칠 일이 줄어요",
  "행사 전에만 하면 돼요",
];
