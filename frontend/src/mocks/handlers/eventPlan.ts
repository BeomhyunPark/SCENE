import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { PLAN_FORM, PLAN_INFO, PLAN_SCHEDULE, PLAN_TASKS } from "../fixtures/eventPlan";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like EventPlanController (DEC-191). The mock calls no AI: whatever comes in, one church's plan
 * comes back. `window.sceneMock.eventPlan.mode` can be "failed", "limit", "plan", "empty" or "cut" (stops
 * in the timetable), `form` false leaves the form out, and `gapMs` puts a wait before each part.
 */
export const eventPlanState: { mode: "ok" | "failed" | "limit" | "plan" | "empty" | "cut"; form: boolean; gapMs: number; sent: { text: string; images: unknown[] } | null } = {
  mode: "ok",
  form: true,
  gapMs: 0,
  sent: null,
};

function parts(): (readonly [string, object])[] {
  if (eventPlanState.mode === "empty") {
    return [["info", { ...PLAN_INFO, name: "", startDate: null, days: 0, place: "", purpose: "", audience: "", budgetWon: null }], ["done", {}]];
  }
  const rows = PLAN_SCHEDULE.map((row) => ["schedule", row] as const);
  if (eventPlanState.mode === "cut") return [["info", PLAN_INFO], ...rows.slice(0, 5), ["failed", { code: "AI_FAILED" }]];
  return [
    ["info", PLAN_INFO],
    ...rows,
    ...PLAN_TASKS.map((task) => ["task", task] as const),
    ...(eventPlanState.form ? [...PLAN_FORM.questions.map((_, index) => ["question", { count: index + 1 }] as const), ["form", PLAN_FORM] as const] : []),
    ["done", {}],
  ];
}

export const eventPlanHandlers = [
  http.post("/api/v1/operator/spaces/:spaceId/event-plan/stream", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    if (eventPlanState.mode === "plan") return problem(409, "PLAN_LIMIT_REACHED", { limit: 1 });
    const input = (await request.json().catch(() => null)) as { text?: string; images?: unknown[] } | null;
    const text = (input?.text ?? "").trim();
    const images = Array.isArray(input?.images) ? input.images : [];
    if (text.length > 30_000 || images.length > 20 || (!text && images.length === 0)) return problem(400, "VALIDATION_FAILED");
    eventPlanState.sent = { text, images };
    if (eventPlanState.mode === "failed") return problem(502, "AI_FAILED");
    if (eventPlanState.mode === "limit") return problem(429, "AI_DAILY_LIMIT");
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      async start(controller) {
        for (const [event, data] of parts()) {
          if (eventPlanState.gapMs > 0) await new Promise((resolve) => setTimeout(resolve, eventPlanState.gapMs));
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        }
        controller.close();
      },
    });
    return new HttpResponse(body, { headers: { "Content-Type": "text/event-stream" } });
  }),
];
