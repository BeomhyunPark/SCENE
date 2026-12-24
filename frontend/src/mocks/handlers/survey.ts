import { downloadLock } from "./applications";
import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import { currentParticipant } from "../participantStore";
import { problem } from "../problem";
import {
  participantSurvey,
  readSurvey,
  respondToSurvey,
  setSurveyStatus,
  surveyResults,
  writeSurveyQuestions,
} from "../surveyStore";

/** Shaped like SurveyController and ParticipantSurveyController (DEC-116). */
export const surveyHandlers = [
  http.get("/api/v1/operator/events/:eventId/survey", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return answer(readSurvey(String(params.eventId), operator.userId));
  }),
  http.put("/api/v1/operator/events/:eventId/survey/questions", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return answer(writeSurveyQuestions(String(params.eventId), operator.userId, await request.json().catch(() => null)));
  }),
  http.post("/api/v1/operator/events/:eventId/survey/:action", async ({ request, params, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const action = String(params.action);
    if (action === "export") {
      if (!(await downloadLock(request))) return problem(400, "VALIDATION_FAILED");
      return new HttpResponse("전체 만족도\r\n5\r\n", {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="survey.xlsx"',
        },
      });
    }
    if (action !== "open" && action !== "close") return problem(404, "RESOURCE_NOT_FOUND");
    return answer(setSurveyStatus(String(params.eventId), operator.userId, action));
  }),
  http.get("/api/v1/operator/events/:eventId/survey/results", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    return answer(surveyResults(String(params.eventId), operator.userId));
  }),
  http.get("/api/v1/participant/survey", () => {
    const participant = currentParticipant();
    if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    const body = participantSurvey(participant.eventId, participant.participantId);
    if (!body) return problem(404, "RESOURCE_NOT_FOUND");
    return HttpResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  }),
  http.put("/api/v1/participant/survey/response", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const participant = currentParticipant();
    if (!participant) return problem(401, "AUTHENTICATION_REQUIRED", { detail: "hidden" });
    return answer(respondToSurvey(participant.eventId, participant.participantId, await request.json().catch(() => null)));
  }),
];

function answer(result: unknown): Response {
  if (result && typeof result === "object" && "code" in result && "status" in result) {
    const failure = result as { status: number; code: string; version?: number };
    return problem(failure.status, failure.code, { version: failure.version, detail: "hidden" });
  }
  return HttpResponse.json(result as Record<string, unknown>);
}
