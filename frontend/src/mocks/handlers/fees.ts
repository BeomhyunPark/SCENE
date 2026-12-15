import { asMember } from "./asMember";
import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import { feePeople, feeSettingsOf, feeCardOn, saveFeePerson, saveFeeSettings } from "../feeStore";
import { eventById, operatorRequests } from "../operatorStore";
import { currentParticipant } from "../participantStore";
import { problem } from "../problem";
import { permissionsFor } from "../taskStore";

/** 회비 (DEC-132), shaped like FeeController and ParticipantFeeController. */
export const feeHandlers = [
  http.get("/api/v1/operator/events/:eventId/fees", ({ request, params }) => {
    const gate = open(String(params.eventId), "FINANCE_READ");
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    return HttpResponse.json({ settings: feeSettingsOf(gate.eventId), people: feePeople(gate.eventId) });
  }),
  http.put("/api/v1/operator/events/:eventId/fees/settings", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "FINANCE_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.expectedVersion !== "number") return invalid("expectedVersion");
    const amount = body.amount ?? null;
    if (amount !== null && (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > 100_000_000))
      return invalid("amount");
    const current = feeSettingsOf(gate.eventId);
    if (current.version !== body.expectedVersion) return problem(409, "CONCURRENT_MODIFICATION", { version: current.version });
    return HttpResponse.json(
      saveFeeSettings(gate.eventId, {
        amount: amount as number | null,
        guide: text(body.guide),
        dueDate: text(body.dueDate),
      }),
    );
  }),
  http.patch("/api/v1/operator/events/:eventId/fees/people/:participantId", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "FINANCE_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.expectedVersion !== "number") return invalid("expectedVersion");
    const participantId = String(params.participantId);
    const person = feePeople(gate.eventId).find((row) => row.participantId === participantId);
    if (!person) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    if (person.version !== body.expectedVersion) return problem(409, "CONCURRENT_MODIFICATION", { version: person.version });
    if ("paid" in body && typeof body.paid !== "boolean") return invalid("paid");
    const change: { paid?: boolean; customAmount?: number | null; memo?: string | null } = {};
    if ("paid" in body) change.paid = body.paid as boolean;
    if ("customAmount" in body) {
      const value = body.customAmount;
      if (value !== null && (typeof value !== "number" || !Number.isInteger(value) || value < 0)) return invalid("customAmount");
      change.customAmount = value as number | null;
    }
    if ("memo" in body) change.memo = text(body.memo);
    saveFeePerson(gate.eventId, participantId, gate.actorName, change);
    return HttpResponse.json(feePeople(gate.eventId).find((row) => row.participantId === participantId));
  }),
  http.get("/api/v1/participant/fee", ({ request }) =>
    asMember(request, () => {
      const participant = currentParticipant();
      if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
      const off = { status: "OFF", amount: null, guide: null, dueDate: null, paidAt: null };
      if (!feeCardOn(participant.eventId)) return HttpResponse.json(off);
      const settings = feeSettingsOf(participant.eventId);
      const mine = feePeople(participant.eventId).find((row) => row.participantId === participant.participantId);
      if (!mine) return HttpResponse.json({ ...off, status: "NOT_ELIGIBLE" });
      return HttpResponse.json(
        {
          status: mine.paid ? "PAID" : "UNPAID",
          amount: mine.amount,
          guide: settings.guide,
          dueDate: settings.dueDate,
          paidAt: mine.paidAt,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }),
  ),
];

function open(
  eventId: string,
  key: "FINANCE_READ" | "FINANCE_WRITE",
  write = false,
): { eventId: string; actorName: string } | { status: number; code: string } {
  const operator = currentOperator();
  if (!operator) return { status: 401, code: "AUTHENTICATION_REQUIRED" };
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, operator.userId, operator.userId);
  if (!("effective" in perms) || !perms.effective.includes(key)) return { status: 403, code: "FORBIDDEN" };
  if (write && event.lifecycleStatus === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  return { eventId, actorName: operator.displayName };
}

function invalid(field: string) {
  return problem(400, "VALIDATION_FAILED", { errors: [{ field }] });
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}
