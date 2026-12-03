import { http, HttpResponse } from "msw";
import type { HistoryCategory } from "../../api/history";
import { historyPage } from "../historyStore";
import { eventById } from "../operatorStore";
import { problem } from "../problem";
import { eventRoleOf, permissionsFor } from "../taskStore";
import { currentOperator } from "./session";

const CATEGORIES = ["CHECKIN", "GROUP", "ROOM", "PUBLICATION", "APPLICATION"];

/**
 * `GET …/history` (I7 #280, DEC-092) like HistoryController: an operator of the event with an
 * effective AUDIT_LOG_READ (OWNER·MANAGER by default, not STAFF), else 404 / 403.
 */
export const historyHandlers = [
  http.get("/api/v1/operator/events/:eventId/history", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
    if (!eventRoleOf(eventId, operator.userId)) return problem(403, "FORBIDDEN");
    const permissions = permissionsFor(eventId, operator.userId, operator.userId);
    if ("status" in permissions || !permissions.effective.includes("AUDIT_LOG_READ")) return problem(403, "FORBIDDEN");
    const url = new URL(request.url);
    const category = url.searchParams.get("category");
    if (category !== null && !CATEGORIES.includes(category)) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "category" }] });
    }
    const limitText = url.searchParams.get("limit");
    const limit = limitText === null ? 50 : Number(limitText);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "limit" }] });
    const page = historyPage(eventId, category as HistoryCategory | null, url.searchParams.get("cursor"), limit);
    return HttpResponse.json(page, { headers: { "Cache-Control": "no-store" } });
  }),
];
