import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { contact, headcountView, mark, operatorScope, participantScope, restart, rideCounts } from "../headcountStore";
import { currentParticipant } from "../participantStore";
import { problem } from "../problem";
import { setRideLead, type RideFailure } from "../rideBoardStore";
import { asMember } from "./asMember";
import { currentOperator } from "./session";

/** Shaped like HeadcountController and ParticipantHeadcountController (DEC-176, api.md "인원 확인"). */
type Call = { request: Request; params: Record<string, string | readonly string[] | undefined>; cookies: Record<string, string> };
type Act = "view" | "mark" | "restart" | "contact";

const operatorBase = "/api/v1/operator/events/:eventId";

function operator(act: Act | "counts" | "lead") {
  return async ({ request, params, cookies }: Call) => {
    const writing = act === "mark" || act === "restart" || act === "lead";
    if (writing && !csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const actor = currentOperator()?.userId;
    if (!actor) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    const rideId = String(params.rideId);
    if (act === "counts") return reply(rideCounts(eventId, actor));
    if (act === "lead") return reply(setRideLead(eventId, rideId, actor, await readJson(request)));
    const scope = operatorScope(eventId, actor, rideId, writing);
    if ("status" in scope) return reply(scope);
    return run(act, eventId, scope, String(params.participantId), request, actor, false);
  };
}

function participant(act: Act, of: "ride" | "group") {
  return ({ request, params, cookies }: Call) => {
    if ((act === "mark" || act === "restart") && !csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    return asMember(request, () => {
      const me = currentParticipant();
      if (!me) return problem(401, "AUTHENTICATION_REQUIRED");
      const scope = participantScope(me.eventId, me.participantId, of === "ride" ? String(params.rideId) : null);
      if (!scope) return problem(404, "RESOURCE_NOT_FOUND");
      return run(act, me.eventId, scope, String(params.participantId), request, null, of === "group");
    });
  };
}

async function run(act: Act, eventId: string, scope: Parameters<typeof mark>[0], participantId: string, request: Request, actor: string | null, group: boolean) {
  if (act === "contact") return reply(contact(eventId, scope, participantId, actor));
  if (act === "restart") restart(scope);
  if (act === "mark") {
    const body = (await readJson(request)) as { present?: unknown } | null;
    const failed = mark(scope, participantId, body?.present);
    if (failed) return reply(failed);
  }
  return reply(headcountView(eventId, scope, group));
}

const targets = [
  ["/api/v1/participant/headcounts/rides/:rideId", (act: Act) => participant(act, "ride")],
  ["/api/v1/participant/headcounts/group", (act: Act) => participant(act, "group")],
  [`${operatorBase}/headcounts/rides/:rideId`, (act: Act) => operator(act)],
] as const;

export const headcountHandlers = [
  http.get(`${operatorBase}/headcounts/rides`, operator("counts")),
  http.put(`${operatorBase}/rides/:rideId/lead`, operator("lead")),
  ...targets.flatMap(([path, handler]) => [
    http.get(path, handler("view")),
    http.put(`${path}/members/:participantId`, handler("mark")),
    http.delete(`${path}/members`, handler("restart")),
    http.get(`${path}/members/:participantId/contact`, handler("contact")),
  ]),
];

function reply(result: object): Response {
  if ("status" in result && typeof (result as RideFailure).status === "number" && "code" in result) {
    const failure = result as RideFailure;
    return problem(failure.status, failure.code, { errors: failure.errors, detail: "hidden" });
  }
  return HttpResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return null;
  }
}
