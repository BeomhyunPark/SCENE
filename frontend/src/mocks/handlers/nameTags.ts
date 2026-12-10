import { http, HttpResponse } from "msw";
import { readNameTags } from "../nameTagStore";
import { operatorRequests } from "../operatorStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/** 명찰 인쇄 (#963, DEC-113), shaped like NameTagController. Never cached, like the real answer. */
export const nameTagHandlers = [
  http.get("/api/v1/operator/events/:eventId/name-tags", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    const result = readNameTags(String(params.eventId), operator.userId);
    if ("status" in result) return problem(result.status, result.code, { detail: "hidden" });
    return HttpResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  }),
];
