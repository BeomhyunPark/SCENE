import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { addTeam, removeTeam, renameTeam, teamBoard, teamExists } from "../teamStore";
import { changeRoleByOwner, eventRoleOf, placeOperator, readPlacement } from "../taskStore";

const BASE = "/api/v1/operator/events/:eventId/teams";

async function readName(request: Request): Promise<string | null> {
  try {
    const body = (await request.json()) as { name?: unknown };
    return typeof body.name === "string" ? body.name : null;
  } catch {
    return null;
  }
}

/** 팀 (#1273), as TeamController: reads for every operator, writes for the event OWNER. */
export const teamHandlers = [
  http.get(BASE, ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json(teamBoard(String(params.eventId), operator.userId));
  }),

  http.post(BASE, async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (eventRoleOf(eventId, operator.userId) !== "OWNER") return problem(403, "FORBIDDEN");
    const result = addTeam(eventId, (await readName(request)) ?? "");
    if (result === "INVALID") return problem(400, "VALIDATION_FAILED", { errors: [{ field: "name" }] });
    if (result === "CONFLICT") return problem(409, "CONFLICT", { errors: [{ field: "name" }] });
    return HttpResponse.json(result, { status: 201 });
  }),

  http.patch(`${BASE}/:teamId`, async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (eventRoleOf(eventId, operator.userId) !== "OWNER") return problem(403, "FORBIDDEN");
    const result = renameTeam(eventId, String(params.teamId), (await readName(request)) ?? "");
    if (result === "MISSING") return problem(404, "RESOURCE_NOT_FOUND");
    if (result === "INVALID") return problem(400, "VALIDATION_FAILED", { errors: [{ field: "name" }] });
    if (result === "CONFLICT") return problem(409, "CONFLICT", { errors: [{ field: "name" }] });
    return HttpResponse.json(result);
  }),

  http.delete(`${BASE}/:teamId`, ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (eventRoleOf(eventId, operator.userId) !== "OWNER") return problem(403, "FORBIDDEN");
    const result = removeTeam(eventId, String(params.teamId));
    if (result === "MISSING") return problem(404, "RESOURCE_NOT_FOUND");
    if (result === "MEMBERS") return problem(409, "CONFLICT", { errors: [{ field: "members" }] });
    return new HttpResponse(null, { status: 200 });
  }),

  http.put("/api/v1/operator/events/:eventId/operators/:userId/team", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (eventRoleOf(eventId, operator.userId) !== "OWNER") return problem(403, "FORBIDDEN");
    const userId = String(params.userId);
    const role = eventRoleOf(eventId, userId);
    if (!role) return problem(404, "RESOURCE_NOT_FOUND");
    if (role === "OWNER") return problem(400, "VALIDATION_FAILED", { errors: [{ field: "userId" }] });
    const body: unknown = await request.json().catch(() => null);
    const placement = readPlacement(body, false);
    if ("code" in placement) return problem(400, "VALIDATION_FAILED", { errors: placement.errors });
    if (placement.teamId && !teamExists(eventId, placement.teamId)) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "teamId" }] });
    }
    // A team and 미배정 are a STAFF's; the 준비팀 takes the role the body names.
    const nextRole = placement.role ?? role;
    if (nextRole !== role) changeRoleByOwner(eventId, operator.userId, userId, { role: nextRole });
    const row = placeOperator(eventId, userId, placement.teamId, placement.unassigned);
    return HttpResponse.json({ ...row, teamId: row?.teamId ?? null, unassigned: row?.unassigned === true });
  }),
];
