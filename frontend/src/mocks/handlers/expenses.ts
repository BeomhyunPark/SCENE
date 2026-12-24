import { http, HttpResponse, delay } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import {
  CATEGORIES,
  addExpense,
  deleteExpense,
  expensePhotoOf,
  expenseSettingsOf,
  expensesOf,
  feeIncomeOf,
  saveExpenseSettings,
  updateExpense,
} from "../expenseStore";
import { eventById } from "../operatorStore";
import { problem } from "../problem";
import { permissionsFor } from "../taskStore";

/** 지출 (DEC-159), shaped like ExpenseController. */
export const expenseHandlers = [
  http.get("/api/v1/operator/events/:eventId/expenses", ({ params }) => {
    const gate = open(String(params.eventId), "FINANCE_READ");
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    return HttpResponse.json({
      settings: expenseSettingsOf(gate.eventId),
      items: expensesOf(gate.eventId),
      fee: feeIncomeOf(gate.eventId),
      categories: CATEGORIES,
      aiAvailable: true,
    });
  }),
  http.post("/api/v1/operator/events/:eventId/expenses", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "FINANCE_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.clientId !== "string") return invalid("clientId");
    const image = body.image as { mediaType?: unknown; data?: unknown } | undefined;
    const photo =
      image && typeof image.mediaType === "string" && typeof image.data === "string" ? { mediaType: image.mediaType, data: image.data } : null;
    if (photo) await delay(1200);
    return HttpResponse.json(addExpense(gate.eventId, body.clientId, body as never, photo));
  }),
  http.patch("/api/v1/operator/events/:eventId/expenses/:id", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "FINANCE_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.expectedVersion !== "number") return invalid("expectedVersion");
    const row = expensesOf(gate.eventId).find((item) => item.id === String(params.id));
    if (!row) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    if (row.version !== body.expectedVersion) return problem(409, "CONCURRENT_MODIFICATION", { version: row.version });
    const { expectedVersion: _ignored, ...change } = body;
    void _ignored;
    return HttpResponse.json(updateExpense(gate.eventId, row.id, change as never));
  }),
  http.delete("/api/v1/operator/events/:eventId/expenses/:id", ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "FINANCE_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    if (!deleteExpense(gate.eventId, String(params.id))) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    return new HttpResponse(null, { status: 204 });
  }),
  http.put("/api/v1/operator/events/:eventId/expenses/settings", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const gate = open(String(params.eventId), "FINANCE_WRITE", true);
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.expectedVersion !== "number") return invalid("expectedVersion");
    const current = expenseSettingsOf(gate.eventId);
    if (current.version !== body.expectedVersion) return problem(409, "CONCURRENT_MODIFICATION", { version: current.version });
    return HttpResponse.json(
      saveExpenseSettings(gate.eventId, {
        budget: typeof body.budget === "number" ? body.budget : null,
        incomes: Array.isArray(body.incomes) ? (body.incomes as { label: string; amount: number }[]) : [],
      }),
    );
  }),
  http.get("/api/v1/operator/events/:eventId/expenses/:id/photo", ({ params }) => {
    const gate = open(String(params.eventId), "FINANCE_READ");
    if ("status" in gate) return problem(gate.status, gate.code, { detail: "hidden" });
    const photo = expensePhotoOf(String(params.id));
    if (!photo) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    const bytes = Uint8Array.from(atob(photo.data), (c) => c.charCodeAt(0));
    return new HttpResponse(bytes, { headers: { "Content-Type": photo.mediaType } });
  }),
];

function open(
  eventId: string,
  key: "FINANCE_READ" | "FINANCE_WRITE",
  write = false,
): { eventId: string } | { status: number; code: string } {
  const operator = currentOperator();
  if (!operator) return { status: 401, code: "AUTHENTICATION_REQUIRED" };
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, operator.userId, operator.userId);
  if (!("effective" in perms) || !perms.effective.includes(key)) return { status: 403, code: "FORBIDDEN" };
  if (write && event.lifecycleStatus === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  return { eventId };
}

function invalid(field: string) {
  return problem(400, "VALIDATION_FAILED", { errors: [{ field }] });
}
