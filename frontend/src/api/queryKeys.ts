export const queryKeys = {
  me: ["operator", "me"] as const,
  spaces: ["operator", "spaces"] as const,
  /** The app owner's overview (#1390). Under "operator" so a login clear resets it. */
  watch: (key: string) => ["operator", "watch", key] as const,
  watchActivity: (key: string, spaceId: string) => ["operator", "watch", key, "activity", spaceId] as const,
  watchAccess: (key: string) => ["operator", "watch", key, "access"] as const,
  events: (spaceId: string, page: number, sort = "") => ["spaces", spaceId, "events", page, sort] as const,
  eventTrash: (spaceId: string) => ["spaces", spaceId, "event-trash"] as const,
  /** Events I operate in any organization (#387). Under "operator" so a login clear resets it. */
  operatedEvents: (page: number, sort = "") => ["operator", "operated-events", page, sort] as const,
  allOperatedEvents: ["operator", "operated-events"] as const,
  eventNames: (spaceId: string) => ["spaces", spaceId, "event-names"] as const,
  leavePreview: (spaceId: string) => ["spaces", spaceId, "leave-preview"] as const,
  spaceMembers: (spaceId: string) => ["spaces", spaceId, "members"] as const,
  spaceProfile: (spaceId: string) => ["spaces", spaceId, "profile"] as const,
  spacePlan: (spaceId: string) => ["spaces", spaceId, "plan"] as const,
  /** AI 사용 내역 (DEC-164); null for someone in no organization. */
  aiUsage: (spaceId: string | null) => ["ai-usage", spaceId] as const,
  spaceInvitations: (spaceId: string) => ["spaces", spaceId, "invitations"] as const,
  event: (eventId: string) => ["events", eventId] as const,
  /** The event's short participant address code (#555). */
  shareCard: (eventId: string) => ["events", eventId, "share-card"] as const,
  eventEntry: (eventId: string) => ["events", eventId, "entry"] as const,
  /** Whether the server has an AI key (DEC-099). Not per event. */
  noticePolish: ["notice-polish"] as const,
  retrospectiveDraft: ["retrospective-draft"] as const,
  aiCredits: (eventId: string) => ["events", eventId, "ai-credits"] as const,
  spaceAiCredits: (spaceId: string) => ["spaces", spaceId, "ai-credits"] as const,
  /** 지금 할 일 (DEC-122): under the event, so a feature change (which invalidates the event) reads it again. */
  nextSteps: (eventId: string) => ["events", eventId, "next-steps"] as const,
  taskSuggest: ["task-suggest"] as const,
  /** 행사 개요 (#1208): purpose, audience, budget. */
  eventOverview: (eventId: string) => ["events", eventId, "overview"] as const,
  retrospective: (eventId: string) => ["events", eventId, "retrospective"] as const,
  /** 결과 보고서 head counts (DEC-183). */
  eventReport: (eventId: string) => ["events", eventId, "report"] as const,
  /** 개인정보 삭제 state of an ended event (DEC-113). */
  privacyCleanup: (eventId: string) => ["events", eventId, "privacy-cleanup"] as const,
  /** 비상 연락 lines (DEC-160). */
  emergencyContacts: (eventId: string) => ["events", eventId, "emergency-contacts"] as const,
  survey: (eventId: string) => ["events", eventId, "survey"] as const,
  surveyResults: (eventId: string) => ["events", eventId, "survey", "results"] as const,
  /** Every task list and detail of an event, e.g. after an operator removal clears assignees. */
  allTasks: (eventId: string) => ["events", eventId, "tasks"] as const,
  tasks: (eventId: string, page: number) => ["events", eventId, "tasks", page] as const,
  task: (eventId: string, taskId: string) => ["events", eventId, "tasks", taskId] as const,
  operators: (eventId: string) => ["events", eventId, "operators"] as const,
  /** 팀 (#1273): the teams and the reader's own. */
  teams: (eventId: string) => ["events", eventId, "teams"] as const,
  /** One team's tasks, under allTasks so a task change reloads it. */
  teamTasks: (eventId: string, teamId: string) => ["events", eventId, "tasks", "team", teamId] as const,
  invitations: (eventId: string) => ["events", eventId, "invitations"] as const,
  permissions: (eventId: string, userId: string) =>
    ["events", eventId, "operators", userId, "permissions"] as const,
  checkInSummary: (eventId: string) => ["events", eventId, "check-ins", "summary"] as const,
  checkIns: (eventId: string) => ["events", eventId, "check-ins"] as const,
  checkInRoster: (eventId: string, query: { q: string; filter: string; mode?: string }) =>
    ["events", eventId, "check-ins", "roster", query] as const,
  /** Every roster page at once for the 조별 view (#288); under checkIns so a check-in reloads it. */
  checkInRosterAll: (eventId: string) => ["events", eventId, "check-ins", "roster-all"] as const,
  /** 전날 인쇄본 (J11 #960): published groups and rooms for paper. */
  printout: (eventId: string) => ["events", eventId, "printout"] as const,
  publishedSchedulePrint: (eventId: string) => ["events", eventId, "printout", "schedule"] as const,
  publishedGroups: (eventId: string) => ["events", eventId, "groups", "published"] as const,
  groupBoard: (eventId: string) => ["events", eventId, "group-board"] as const,
  groupSeparations: (eventId: string) => ["events", eventId, "group-separations"] as const,
  groupTogethers: (eventId: string) => ["events", eventId, "group-togethers"] as const,
  /** 간단히 보기 인적사항의 연락처 (#956): one person, read only when the popup opens. Not under group-board so a board reload does not read it again. */
  groupContact: (eventId: string, participantId: string) => ["events", eventId, "group-contact", participantId] as const,
  /** 숙소 배정판 (G3 #458). */
  roomBoard: (eventId: string) => ["events", eventId, "room-board"] as const,
  /** Without a lane: every lane's board (DEC-134), for invalidation. */
  /** 인원 확인 numbers of every vehicle, and one vehicle's list (DEC-176). */
  rideHeadcounts: (eventId: string) => ["events", eventId, "ride-headcounts"] as const,
  rideHeadcount: (eventId: string, rideId: string) => ["events", eventId, "ride-headcount", rideId] as const,
  rideBoard: (eventId: string, lane?: { leg: string; kind: string }) =>
    lane ? (["events", eventId, "ride-board", lane.leg, lane.kind] as const) : (["events", eventId, "ride-board"] as const),
  /** 회비 (DEC-132): settings and the 입금 확인 list. */
  feeBoard: (eventId: string) => ["events", eventId, "fees"] as const,
  questionBoard: (eventId: string) => ["events", eventId, "questions"] as const,
  /** 정원과 대기 (DEC-158). */
  /** Under the applicant table: an edit or a cancel changes the counts too (DEC-180). */
  attendanceCheck: (eventId: string) => ["events", eventId, "applications", "table", "attendance-check"] as const,
  capacity: (eventId: string) => ["events", eventId, "capacity"] as const,
  expenseBoard: (eventId: string) => ["events", eventId, "expenses"] as const,
  /** 행사 참가자 설정 (DEC-083 §2): 조원 명단 스위치와 숙소 공개 범위. */
  participantSettings: (eventId: string) => ["events", eventId, "participant-settings"] as const,
  /** Schedule working copy (C4). The editor reads the same entry for days, slots and the item. */
  scheduleBoard: (eventId: string) => ["events", eventId, "schedule"] as const,
  /** 큐시트 of one item (DEC-177). */
  cueSheet: (eventId: string, itemId: string) => ["events", eventId, "cues", itemId] as const,
  schedulePaste: ["schedule-paste"] as const,
  scheduleChoices: (eventId: string, itemId: string) => ["events", eventId, "schedule", itemId, "choices"] as const,
  scheduleChoicePeople: (eventId: string, itemId: string) => ["events", eventId, "schedule", itemId, "choices", "people"] as const,
  /** AI에게 묻기 (DEC-193). Not under the event: a change to the event does not read the conversation again. */
  ask: (eventId: string) => ["ask", eventId] as const,
  formImport: ["form-import"] as const,
  forms: (eventId: string, page: number) => ["events", eventId, "forms", page] as const,
  form: (eventId: string, formId: string) => ["events", eventId, "forms", formId] as const,
  applications: (eventId: string, page: number) => ["events", eventId, "applications", page] as const,
  applicationSummary: (eventId: string) => ["events", eventId, "applications", "summary"] as const,
  applicationTable: (eventId: string) => ["events", eventId, "applications", "table"] as const,
  /** 참가 현황 운영 시트 (#509): operator columns, rows, cell values and formats. */
  rosterSheet: (eventId: string) => ["events", eventId, "roster-sheet"] as const,
  /** 식수 현황 (#454): read again every 10 seconds while visible. */
  mealCounts: (eventId: string) => ["events", eventId, "meal-counts"] as const,
  nameTags: (eventId: string) => ["events", eventId, "name-tags"] as const,
  /** 명찰 템플릿 (#990). */
  /** 행사 디자인 저장 (DEC-186), one per kind. */
  eventDesign: (eventId: string, kind: string) => ["events", eventId, "designs", kind] as const,
  hallScreen: (eventId: string, itemId: string) => ["events", eventId, "hall-screen", itemId] as const,
  nameTagTemplate: (eventId: string) => ["events", eventId, "name-tag-template"] as const,
  nameTagAi: ["name-tag-ai"] as const,
  /** Whether the server can make AI designs (DEC-190). Off hides the 디자인 menu. */
  designAi: ["design-ai"] as const,
  designDrafts: (eventId: string) => ["events", eventId, "design-drafts"] as const,
  application: (eventId: string, applicationId: string) =>
    ["events", eventId, "applications", "detail", applicationId] as const,
  /** Every notice list and detail of an event: one invalidation after any notice write (D3). */
  notices: (eventId: string) => ["events", eventId, "notices"] as const,
  noticeList: (eventId: string, filter: string) => ["events", eventId, "notices", "list", filter] as const,
  notice: (eventId: string, noticeId: string) => ["events", eventId, "notices", "detail", noticeId] as const,
  noticeAudience: (eventId: string) => ["events", eventId, "notices", "audience-options"] as const,
  /** The 운영진 공지 card on the operator event home (STAFF audience, published, 3). */
  staffNotices: (eventId: string) => ["events", eventId, "notices", "staff"] as const,
  /** Operator refresh check of one event (#436); the badge reads it. */
  operatorUpdates: (eventId: string) => ["events", eventId, "operator-updates"] as const,
  /** Every page of the operator's notification list of one event (#436). */
  spaceNotifications: (spaceId: string) => ["spaces", spaceId, "notifications"] as const,
  spaceNotificationsBadge: (spaceId: string) => ["spaces", spaceId, "notifications-badge"] as const,
  operatorNotifications: (eventId: string) => ["events", eventId, "operator-notifications"] as const,
  notificationSettings: (eventId: string) => ["events", eventId, "notification-settings"] as const,
  /** 기록 (I7 #280): one list per filter; `null` is 전체. */
  history: (eventId: string, category: string | null) => ["events", eventId, "history", category ?? "ALL"] as const,
  applicationRevisions: (eventId: string, applicationId: string) =>
    ["events", eventId, "applications", "revisions", applicationId] as const,
  publicEntry: (code: string) => ["public", "entries", code] as const,
  publicForm: (eventId: string, formId: string) => ["public", "forms", eventId, formId] as const,
  participantMe: (eventId: string) => ["participant", "me", eventId] as const,
  participantCheckIn: (eventId: string) => ["participant", "check-in", eventId] as const,
  /** DEC-135: under the check-in key, so what reloads the QR also reloads the family QR. */
  participantFamilyCheckIn: (eventId: string) => ["participant", "check-in", eventId, "family"] as const,
  participantGroup: (eventId: string) => ["participant", "group", eventId] as const,
  /**
   * One member opened by the leader (DEC-083 §3). Deliberately not under `participantGroup`: an
   * `updates.group` change must not read it again, since each read with a phone is logged.
   */
  participantGroupMember: (eventId: string, participantId: string) =>
    ["participant", "group-member", eventId, participantId] as const,
  /**
   * Participant home cards (DEC-080). A card reading more than one request keeps this key as the
   * prefix, e.g. `[...queryKeys.participantNotices(eventId), "detail", noticeId]`, so the one
   * invalidation from `participant/updateTargets.ts` reloads all of them.
   */
  participantHome: (eventId: string) => ["participant", "home", eventId] as const,
  /** DEC-116: under `participantHome`, so `updates.home` (open/close) reloads it. */
  participantSurvey: (eventId: string) => ["participant", "home", eventId, "survey"] as const,
  participantSchedule: (eventId: string) => ["participant", "schedule", eventId] as const,
  participantChoices: (eventId: string, itemId: string) => ["participant", "schedule", eventId, itemId, "choices"] as const,
  participantNotices: (eventId: string) => ["participant", "notices", eventId] as const,
  participantRooms: (eventId: string) => ["participant", "rooms", eventId] as const,
  participantRides: (eventId: string) => ["participant", "rides", eventId] as const,
  /** 인원 확인 list (DEC-176): `target` is a ride id or "group". Not under the ride or group key: it reads by itself. */
  participantHeadcount: (eventId: string, target: string, memberId: string | null) =>
    ["participant", "headcount", eventId, target, memberId] as const,
  /** 회비 card (DEC-132): reloaded when `updates.fee` changes. */
  participantFee: (eventId: string) => ["participant", "fee", eventId] as const,
  participantQuestions: (eventId: string) => ["participant", "questions", eventId] as const,
  participantApplication: (eventId: string) => ["participant", "application", eventId] as const,
  participantNotifications: (eventId: string) => ["participant", "notifications", eventId] as const,
  /** D7: whether the server sends web push, and its key. Under `participantAll`, so it leaves with the session. */
  participantPush: () => ["participant", "push"] as const,
  operatorPush: () => ["operator", "push"] as const,
  /** Every participant read of the event, removed on logout. */
  participantAll: ["participant"] as const,
};
