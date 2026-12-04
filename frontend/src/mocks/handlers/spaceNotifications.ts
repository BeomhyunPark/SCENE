import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { spacesFor } from "../operatorStore";
import { problem } from "../problem";
import { markRead, pageOf } from "../spaceNotificationStore";
import { currentOperator } from "./session";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** Like SpaceNotificationController: 404 for a space the user is not in, 403 unless OWNER (#604). */
function open(spaceId: string): { userId: string } | Response {
  const operator = currentOperator();
  if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
  const role = spacesFor(operator.userId).find((space) => space.spaceId === spaceId)?.role;
  if (!role) return problem(404, "RESOURCE_NOT_FOUND");
  if (role !== "OWNER") return problem(403, "FORBIDDEN");
  return { userId: operator.userId };
}

export const spaceNotificationHandlers = [
  http.get("/api/v1/operator/spaces/:spaceId/notifications", ({ request, params }) => {
    const opened = open(String(params.spaceId));
    if (opened instanceof Response) return opened;
    const url = new URL(request.url);
    const beforeText = url.searchParams.get("before");
    const limitText = url.searchParams.get("limit");
    const before = beforeText === null ? null : Number(beforeText);
    const limit = limitText === null ? 30 : Number(limitText);
    if (before !== null && (!Number.isInteger(before) || before < 1)) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "before" }] });
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "limit" }] });
    return HttpResponse.json(pageOf(String(params.spaceId), opened.userId, before, limit), NO_STORE);
  }),

  http.post("/api/v1/operator/spaces/:spaceId/notifications/read", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const opened = open(String(params.spaceId));
    if (opened instanceof Response) return opened;
    const unread = markRead(String(params.spaceId), opened.userId, await request.json().catch(() => null));
    if (unread === null) return problem(400, "VALIDATION_FAILED", { errors: [{ field: "body" }] });
    return HttpResponse.json({ unreadCount: unread }, NO_STORE);
  }),
];
