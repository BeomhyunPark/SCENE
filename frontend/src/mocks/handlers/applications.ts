import { http, HttpResponse } from "msw";
import type { ApplicationAnswer } from "../../api/applications";
import { formatAnswer } from "../../components/answerDisplay";
import { formatSubmittedAt } from "../../components/eventFormat";
import { currentOperator } from "./session";
import { attendanceMode, attendedSlotIds, eventMeeting, formSlots } from "../attendedSlots";
import { eventFormDetail, eventFormId, formFields, requireEventRead } from "../formStore";
import { eventById, operatorRequests } from "../operatorStore";
import { permissionsFor } from "../taskStore";
import {
  applicationRevisions,
  operatorAddParticipant,
  operatorReviseApplication,
  birthDateAccepted,
  setParticipantBirthDate,
  restoreParticipantApplication,
  submittedApplication,
  submittedApplications,
  tableApplications,
  withdrawalOf,
  withdrawnApplications,
  withdrawParticipantApplication,
} from "../participantStore";
import { cancelForWithdraw, checkedInAtOf } from "../checkInStore";
import { previousGroupOf, restoreToBoard, withdrawFromBoard, workingGroupOf } from "../groupStore";
import { localUsers } from "../fixtures/seed";
import { problem } from "../problem";
import { csrfMatches } from "../csrf";
import { operationOf, writeOperation } from "../operationStore";
import { applicationSummary } from "../applicationSummary";
import { waitingList } from "../capacityStore";
import { roomCell, roomPublishedAt, tableStay } from "../deskRooms";
import { markSeenRevision, seenRevisionOf } from "../seenRevisionStore";
import { arrivalStandings } from "../mealCounts";

const DEFAULT_SIZE = 50;
const MAX_SIZE = 100;
const STATUSES = new Set(["SUBMITTED", "SUPERSEDED", "WITHDRAWN"]);

/**
 * Operator application reads, shaped like OperatorApplicationController. Applications come from the
 * public submit store, so a mock submit shows up here. The access key, participant session, and
 * phone stay off the list.
 */
export const applicationHandlers = [
  http.get("/api/v1/operator/events/:eventId/applications", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const url = new URL(request.url);
    operatorRequests.push({ method: "GET", url: url.pathname + url.search });
    const eventId = String(params.eventId);
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const applicantGate = requireApplicantRead(eventId, operator.userId);
    if (applicantGate) return applicantGate;
    if (url.searchParams.has("sort")) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "sort" }], detail: "hidden" });
    }
    const statuses = url.searchParams.getAll("status");
    if (statuses.some((status) => !STATUSES.has(status))) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "status" }], detail: "hidden" });
    }
    const size = sizeParam(url);
    if (size > MAX_SIZE) return problem(400, "PAGE_SIZE_EXCEEDED", { detail: "hidden" });
    const page = pageParam(url);
    const rows = submittedApplications(eventId);
    const items = rows.slice(page * size, page * size + size);
    const totalPages = rows.length === 0 ? 0 : Math.ceil(rows.length / size);
    return HttpResponse.json({
      items,
      page: { number: page, size, totalItems: rows.length, totalPages },
    });
  }),

  // Summary (#251, DEC-073), counted with ApplicationSummaryService's rules. Registered before the
  // detail route so "summary" is not read as an application id. Same read gate as the list.
  http.get("/api/v1/operator/events/:eventId/applications/summary", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code, { detail: "hidden" });
    // #1033: the counts for EVENT_READ, the carpool and mobility names only with PARTICIPANT_READ.
    return HttpResponse.json(applicationSummary(eventId, requireApplicantRead(eventId, operator.userId) === null));
  }),

  // 참가 현황 table (#308), shaped like ApplicationTableController. EVENT_READ or a space
  // OWNER/ADMIN reads; phone questions only with PARTICIPANT_CONTACT_READ; groups only with
  // GROUP_WRITE. Must stay before the :applicationId route.
  http.get("/api/v1/operator/events/:eventId/applications/table", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const applicantGate = requireApplicantRead(eventId, operator.userId);
    if (applicantGate) return applicantGate;
    const perms = permissionsFor(eventId, operator.userId, operator.userId);
    const effective = "effective" in perms ? perms.effective : [];
    const contact = effective.includes("PARTICIPANT_CONTACT_READ");
    const groupVisible = effective.includes("GROUP_WRITE");
    const rows = tableApplications(eventId);
    const standings = arrivalStandings(eventId);
    const formId = rows[0]?.formId ?? formOf(eventId);
    const fields = formId ? formFields(eventId, formId) : [];
    const columns = fields
      .map((field) => ({
        fieldId: field.fieldId,
        kind: field.kind,
        systemKey: field.systemKey,
        presetKey: field.presetKey ?? null,
        label: field.label,
        position: field.position,
        answerType: field.answerType,
        hidden: field.hidden,
        config: field.config,
        contact: field.systemKey === "PHONE" || (isText(field.answerType) && field.config.format === "PHONE"),
      }))
      .filter((column) => contact || !column.contact);
    const shown = new Set(columns.map((column) => column.fieldId));
    // DEC-074: the same slots and per-person rule as the summary mock (attendedSlots).
    const form = eventFormDetail(eventId);
    const slots = form && form.formId === formId ? formSlots(form, eventMeeting(eventId)) : null;
    return HttpResponse.json(
      {
        formId: formId ?? null,
        contactVisible: contact && columns.some((column) => column.contact),
        groupVisible,
        columns,
        rows: rows.map((row) => ({
          applicationId: row.applicationId,
          participantId: row.participantId,
          submittedAt: row.submittedAt,
          answers: Object.fromEntries(Object.entries(row.answers).filter(([fieldId]) => shown.has(fieldId))),
          group: groupVisible ? workingGroupOf(eventId, row.participantId) : null,
          checkedInAt: checkedInAtOf(eventId, row.participantId),
          slotIds: form && slots ? attendedSlotIds(form, slots, new Map(Object.entries(row.answers))) : null,
          operation: operationOf(row.applicationId),
          revision: row.revision,
          revisedBy: row.revisedBy,
          seenRevision: seenRevisionOf(eventId, operator.userId, row.participantId),
          addedByOperator: row.addedByOperator,
          ...tableStay(eventId, row.participantId),
          arrival: standings.byParticipant.get(row.participantId) ?? null,
        })),
        slots,
        withdrawn: withdrawnApplications(eventId).map((row) => ({
          ...row,
          previousGroup: groupVisible ? previousGroupOf(eventId, row.participantId) : null,
          checkedInAt: checkedInAtOf(eventId, row.participantId),
        })),
        waiting: waitingList(eventId),
        roomPublishedAt: roomPublishedAt(eventId),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }),

  // Revisions of the application's participant, newest first (DEC-078 §4, #437). Detail's access.
  http.get("/api/v1/operator/events/:eventId/applications/:applicationId/revisions", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const items = applicationRevisions(eventId, String(params.applicationId));
    if (!items) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const applicantGate = requireApplicantRead(eventId, operator.userId);
    if (applicantGate) return applicantGate;
    return HttpResponse.json({ items });
  }),

  http.get("/api/v1/operator/events/:eventId/applications/:applicationId", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const detail = submittedApplication(eventId, String(params.applicationId));
    if (!detail) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const gate = requireEventRead(eventId, operator.userId);
    if (gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const applicantGate = requireApplicantRead(eventId, operator.userId);
    if (applicantGate) return applicantGate;
    // #332: phone answers only with PARTICIPANT_CONTACT_READ, the table's rule; otherwise value null.
    const perms = permissionsFor(eventId, operator.userId, operator.userId);
    const contactVisible = ("effective" in perms ? perms.effective : []).includes("PARTICIPANT_CONTACT_READ");
    // #844: opening the detail hides 수정됨 for this operator until the next revision.
    // #859: the revision seen before this read lets the detail highlight what changed since.
    const previousSeenRevision = markSeenRevision(eventId, operator.userId, detail.participantId, detail.revision);
    return HttpResponse.json({
      ...detail,
      previousSeenRevision,
      contactVisible,
      operation: operationOf(detail.applicationId),
      withdrawal: withdrawalOf(eventId, detail.applicationId),
      answers: detail.answers.map((answer) => {
        const contact = answer.systemKey === "PHONE" || (isText(answer.answerType) && (answer.config as { format?: unknown } | null)?.format === "PHONE");
        return { ...answer, contact, value: contact && !contactVisible ? null : answer.value };
      }),
    });
  }),

  // 생년월일로 들어오게 하기 (DEC-121 §8), shaped like ParticipantSignInResetController: 404 → 403 → 400 → 409 archived.
  http.put("/api/v1/operator/events/:eventId/participants/:participantId/sign-in", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "PUT", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    const event = eventById(eventId);
    if (!event) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const known = tableApplications(eventId).some((row) => row.participantId === String(params.participantId));
    if (!known) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const perms = permissionsFor(eventId, operator.userId, operator.userId);
    if ("status" in perms) return problem(perms.status, perms.code, { detail: "hidden" });
    if (!perms.effective.includes("PARTICIPANT_WRITE")) return problem(403, "FORBIDDEN", { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as { birthDate?: unknown } | null;
    if (!body || !birthDateAccepted(body.birthDate)) return problem(400, "VALIDATION_FAILED", { detail: "hidden" });
    if (event.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED", { detail: "hidden" });
    if (!setParticipantBirthDate(eventId, String(params.participantId), body.birthDate)) {
      return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    }
    return new HttpResponse(null, { status: 204 });
  }),

  // 신청 취소 (DEC-084), shaped like ApplicationWithdrawalController: 404 → 403 → 400 → 409 event state.
  http.post("/api/v1/operator/events/:eventId/applications/:applicationId/withdraw", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    const applicationId = String(params.applicationId);
    const event = eventById(eventId);
    if (!event || !submittedApplication(eventId, applicationId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const gate = writeGate(eventId, operator.userId);
    if (gate) return gate;
    const text = await request.text();
    const body = (text ? (JSON.parse(text) as Record<string, unknown>) : {}) ?? {};
    const reason = typeof body.reason === "string" ? body.reason.trim() : null;
    if ((body.reason != null && typeof body.reason !== "string") || (reason && [...reason].length > 200)) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "reason" }], detail: "hidden" });
    }
    if (event.lifecycleStatus === "ENDED") return problem(409, "EVENT_ENDED", { detail: "hidden" });
    if (event.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED", { detail: "hidden" });
    const result = withdrawParticipantApplication(eventId, applicationId, {
      withdrawnAt: new Date().toISOString(),
      withdrawnBy: "OPERATOR",
      withdrawnByDisplayName: localUsers.find((user) => user.userId === operator.userId)?.displayName ?? null,
      reason: reason || null,
      reapplyBlocked: body.blockReapply === true,
    });
    if (!result || "stale" in result) return problem(409, "CONCURRENT_MODIFICATION", { detail: "hidden" });
    const removedGroup = result.already ? null : withdrawFromBoard(eventId, result.participantId);
    // The check-in goes with the withdraw (#915); the response carries the time it cancelled.
    const checkedInAt = result.already ? null : cancelForWithdraw(eventId, result.participantId, operator.userId);
    return HttpResponse.json({
      result: result.already ? "ALREADY_WITHDRAWN" : "WITHDRAWN",
      applicationId,
      participantId: result.participantId,
      withdrawal: result.withdrawal,
      removedGroup,
      checkedInAt,
    });
  }),

  // 되돌리기 (DEC-084 §3). The group does not come back.
  http.post("/api/v1/operator/events/:eventId/applications/:applicationId/restore", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    const applicationId = String(params.applicationId);
    const event = eventById(eventId);
    if (!event || !submittedApplication(eventId, applicationId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const gate = writeGate(eventId, operator.userId);
    if (gate) return gate;
    if (event.lifecycleStatus === "ENDED") return problem(409, "EVENT_ENDED", { detail: "hidden" });
    if (event.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED", { detail: "hidden" });
    const result = restoreParticipantApplication(eventId, applicationId);
    if (!result) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const previousGroup = result.already ? null : restoreToBoard(eventId, result.participantId);
    return HttpResponse.json({
      result: result.already ? "ALREADY_SUBMITTED" : "RESTORED",
      applicationId,
      participantId: result.participantId,
      previousGroup,
      reapplyBlocked: result.reapplyBlocked,
      checkedInAt: checkedInAtOf(eventId, result.participantId),
    });
  }),

  // 운영자 신청 수정하기 (DEC-088 §2), shaped like OperatorApplicationEditController#revise.
  http.put("/api/v1/operator/events/:eventId/applications/:applicationId/answers", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "PUT", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    const applicationId = String(params.applicationId);
    if (!eventById(eventId) || !submittedApplication(eventId, applicationId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const gate = writeGate(eventId, operator.userId);
    if (gate) return gate;
    const perms = permissionsFor(eventId, operator.userId, operator.userId);
    const contactVisible = ("effective" in perms ? perms.effective : []).includes("PARTICIPANT_CONTACT_READ");
    const result = operatorReviseApplication(eventId, applicationId, await jsonBody(request), operatorOf(operator.userId), contactVisible);
    if ("code" in result) return problem(result.status, result.code, { ...result.extensions, detail: "hidden" });
    return HttpResponse.json(result);
  }),

  // 참가자 직접 추가 (DEC-088 §3). The temporary number is in this answer only.
  http.post("/api/v1/operator/events/:eventId/applications", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname });
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const gate = writeGate(eventId, operator.userId);
    if (gate) return gate;
    const result = operatorAddParticipant(eventId, await jsonBody(request), operatorOf(operator.userId));
    if ("code" in result) return problem(result.status, result.code, { ...result.extensions, detail: "hidden" });
    return HttpResponse.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  }),

  // 운영 정보 저장 (#335, DEC-075), shaped like ApplicationOperationController. The memo body never
  // goes into an error response.
  http.put("/api/v1/operator/events/:eventId/applications/:applicationId/operation", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "PUT", url: new URL(request.url).pathname });
    const text = await request.text();
    let body: unknown;
    try {
      body = text.length === 0 ? {} : (JSON.parse(text) as unknown);
    } catch {
      body = null;
    }
    const result = writeOperation(String(params.eventId), String(params.applicationId), operator.userId, body);
    if ("code" in result) {
      return problem(result.status, result.code, {
        errors: result.errors,
        version: result.version,
        applicationStatus: result.applicationStatus,
        detail: "hidden",
      });
    }
    return HttpResponse.json(result);
  }),

  // Applicant CSV, shaped like OperatorApplicationController#export (#233). Effective DATA_EXPORT
  // only; EVENT_READ alone is 403. Hidden questions keep a "(숨김)" column; a missing answer is empty.
  // #1406: a purpose and a 6+ character password, as the server asks. The mock cannot encrypt, so
  // it answers with the cells as CSV text under the .xlsx content type.
  http.post("/api/v1/operator/events/:eventId/applications/export", async ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const lock = await downloadLock(request);
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname, body: lock });
    const eventId = String(params.eventId);
    const event = eventById(eventId);
    if (!event) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const perms = permissionsFor(eventId, operator.userId, operator.userId);
    if ("status" in perms) return problem(perms.status, perms.code, { detail: "hidden" });
    if (!perms.effective.includes("DATA_EXPORT")) return problem(403, "FORBIDDEN", { detail: "hidden" });
    if (!lock) return problem(400, "VALIDATION_FAILED");
    const rows = submittedApplications(eventId);
    const formId = rows[0]?.formId;
    const fields = formId ? formFields(eventId, formId) : [];
    const table: string[][] = [["제출 시각", ...fields.map((field) => (field.hidden ? `${field.label} (숨김)` : field.label))]];
    // DEC-074: a RANGE setup adds 참석 일정 last, the same slots as the table and the summary.
    const form = eventFormDetail(eventId);
    const slots = form && form.formId === formId && attendanceMode(form) === "RANGE" ? formSlots(form, eventMeeting(eventId)) : null;
    if (slots) table[0].push("참석 일정");
    // G5 (#460): 방 is always last, from the room publication.
    table[0].push("방");
    const participantOf = new Map(tableApplications(eventId).map((item) => [item.applicationId, item.participantId]));
    for (const row of rows) {
      const detail = submittedApplication(eventId, row.applicationId);
      const answers = detail?.answers ?? [];
      const line = [
        formatSubmittedAt(row.submittedAt),
        ...fields.map((field) => {
          const answer = answers.find((item) => item.fieldId === field.fieldId);
          return answer ? formatAnswer(answer as ApplicationAnswer) : "";
        }),
      ];
      if (form && slots) {
        const ids = attendedSlotIds(form, slots, new Map(answers.map((answer) => [answer.fieldId, answer.value as Record<string, unknown>])));
        line.push(
          ids === null
            ? ""
            : slots.filter((slot) => ids.includes(slot.slotId)).map((slot) => `${slot.dayLabel} ${slot.label}`).join(", "),
        );
      }
      line.push(roomCell(eventId, participantOf.get(row.applicationId)));
      table.push(line);
    }
    return sheetFile(table, `${event.name}_신청자.xlsx`);
  }),

  // The 참가 현황 table from the screen (#846, #1406), shaped like OperatorApplicationController#sheet.
  http.post("/api/v1/operator/events/:eventId/applications/sheet", async ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = (await request.clone().json().catch(() => null)) as { header?: string[]; rows?: string[][]; applicationIds?: string[] } | null;
    const lock = await downloadLock(request);
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname, body });
    const eventId = String(params.eventId);
    const event = eventById(eventId);
    if (!event) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const perms = permissionsFor(eventId, operator.userId, operator.userId);
    if ("status" in perms) return problem(perms.status, perms.code, { detail: "hidden" });
    if (!perms.effective.includes("DATA_EXPORT")) return problem(403, "FORBIDDEN", { detail: "hidden" });
    if (!lock || !body?.header || !body.rows) return problem(400, "VALIDATION_FAILED");
    return sheetFile([body.header, ...body.rows], `${event.name}_참가현황.xlsx`);
  }),
];

/** The purpose and password of a download, or null when either is missing or the password is short. */
export async function downloadLock(request: Request): Promise<{ purpose: string; password: string } | null> {
  const body = (await request.json().catch(() => null)) as { purpose?: unknown; password?: unknown } | null;
  const purpose = typeof body?.purpose === "string" ? body.purpose.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!purpose || password.length < 6 || password.length > 64) return null;
  return { purpose, password: "*".repeat(password.length) };
}

function sheetFile(table: string[][], name: string): HttpResponse<string> {
  const body = table.map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
  return new HttpResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Export-Count": String(table.length - 1),
    },
  });
}

function isText(type: string): boolean {
  return type === "SHORT_TEXT" || type === "LONG_TEXT";
}

function formOf(eventId: string): string | undefined {
  return eventFormId(eventId);
}

/** Same rules as the server's ApplicationCsv: formula prefix, then RFC 4180 quoting. */
function csvCell(raw: string): string {
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function pageParam(url: URL): number {
  const value = Number(url.searchParams.get("page") ?? "0");
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function sizeParam(url: URL): number {
  const value = Number(url.searchParams.get("size") ?? String(DEFAULT_SIZE));
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_SIZE;
}

/** Effective PARTICIPANT_WRITE, like the server's withdraw and restore. */
async function jsonBody(request: Request): Promise<unknown> {
  const text = await request.text();
  try {
    return text.length === 0 ? {} : (JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

function operatorOf(userId: string): { userId: string; displayName: string | null } {
  return { userId, displayName: localUsers.find((user) => user.userId === userId)?.displayName ?? null };
}

/** #1033: the table, list, detail and revisions need PARTICIPANT_READ, like the name tags; a space OWNER/ADMIN reads too. */
function requireApplicantRead(eventId: string, userId: string) {
  const perms = permissionsFor(eventId, userId, userId);
  if ("effective" in perms && !perms.effective.includes("PARTICIPANT_READ")) {
    return problem(403, "FORBIDDEN", { detail: "hidden" });
  }
  return null;
}

function writeGate(eventId: string, userId: string) {
  const perms = permissionsFor(eventId, userId, userId);
  if ("status" in perms) return problem(perms.status, perms.code, { detail: "hidden" });
  if (!perms.effective.includes("PARTICIPANT_WRITE")) return problem(403, "FORBIDDEN", { detail: "hidden" });
  return null;
}
