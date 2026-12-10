import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { readNameTags } from "../nameTagStore";
import { readNameTagTemplate, writeNameTagTemplate } from "../nameTagTemplateStore";
import { operatorRequests } from "../operatorStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * 명찰 (#963, #990), shaped like NameTagController, NameTagTemplateController and NameTagAiController. The mock AI is
 * on and calls nothing: "레퍼런스" answers one fixed draft and "명찰 만들기" three, all with the event's words only.
 */
export const nameTagHandlers = [
  http.get("/api/v1/operator/events/:eventId/name-tags", ({ request, params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    operatorRequests.push({ method: "GET", url: new URL(request.url).pathname });
    const result = readNameTags(String(params.eventId), operator.userId);
    if ("status" in result) return problem(result.status, result.code, { detail: "hidden" });
    return HttpResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  }),
  http.get("/api/v1/operator/events/:eventId/name-tag-template", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const result = readNameTagTemplate(String(params.eventId), operator.userId);
    if ("status" in result) return problem(result.status, result.code);
    return HttpResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  }),
  http.put("/api/v1/operator/events/:eventId/name-tag-template", async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = (await request.json().catch(() => null)) as { template?: unknown; expectedVersion?: unknown } | null;
    const result = writeNameTagTemplate(String(params.eventId), operator.userId, body?.template, body?.expectedVersion);
    if ("status" in result) return problem(result.status, result.code, "extra" in result ? result.extra : undefined);
    return HttpResponse.json(result);
  }),
  http.get("/api/v1/operator/name-tag-ai", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/name-tag-template/ai/:kind", async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = (await request.json().catch(() => null)) as { card?: { widthMm?: number; heightMm?: number }; images?: unknown[] } | null;
    const width = body?.card?.widthMm ?? 105;
    const height = body?.card?.heightMm ?? 148;
    if (params.kind === "reference" && (!Array.isArray(body?.images) || body.images.length === 0)) return problem(400, "VALIDATION_FAILED");
    const names = params.kind === "reference" ? ["레퍼런스 따라 만들기"] : ["차분한 명조", "굵은 포스터", "깔끔한 고딕"];
    return HttpResponse.json({ drafts: names.map((name, index) => ({ name, dropped: 0, template: mockDraft(width, height, index) })) });
  }),
];

function mockDraft(width: number, height: number, variant: number) {
  const font = ["myeongjo", "display", "gothic"][variant % 3];
  const text = (id: string, y: number, h: number, value: string, size: number, fit = false) => ({
    id,
    type: "text",
    x: fit ? width * 0.08 : 5,
    y,
    w: fit ? width * 0.84 : width - 10,
    h,
    text: value,
    font,
    size,
    weight: 900,
    color: "#1f2a5a",
    letterSpacing: fit ? 0.2 : 0,
    lineHeight: 1.2,
    align: "center",
    fit,
  });
  return {
    schema: 1,
    card: { widthMm: width, heightMm: height },
    front: {
      background: "#ffffff",
      elements: [
        { id: "bg", type: "image", x: 0, y: 0, w: width, h: height, src: null, role: "background", fit: "cover", opacity: 1 },
        text("org", height * 0.06, 8, "{조직 이름}", 9),
        text("title", height * 0.15, 18, "{행사 이름}", 22),
        text("role", height * 0.38, 10, "{조 역할}", 16),
        text("name", height * 0.46, height * 0.2, "{이름}", 48, true),
        { id: "logo", type: "image", x: width / 2 - 10, y: height - 18, w: 20, h: 12, src: null, role: "logo", fit: "contain", opacity: 1 },
      ],
    },
    back: { background: "#ffffff", elements: [{ id: "tt", type: "timetable", x: 3, y: 3, w: width - 6, h: height - 6, size: 6, color: "#000000", startHour: 7, endHour: 26 }] },
  };
}
