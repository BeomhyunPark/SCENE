import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { readEntry, resolveEntry } from "../entryStore";
import { problem } from "../problem";

/** Shaped like EntryController (#555). */
export const entryHandlers = [
  http.get("/api/v1/operator/events/:eventId/entry", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = readEntry(String(params.eventId), operator.userId);
    if ("status" in result) return problem(result.status, result.code);
    return HttpResponse.json(result);
  }),
  http.get("/api/v1/public/entries/:code", ({ params }) => {
    const result = resolveEntry(String(params.code));
    if ("status" in result) return problem(result.status, result.code);
    return HttpResponse.json(result);
  }),
];
