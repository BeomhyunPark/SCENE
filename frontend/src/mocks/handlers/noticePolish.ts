import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like NoticePolishController (DEC-099). The mock does not call any AI: it returns a fixed,
 * readable rewrite so the screen can be seen. A body containing "실패" answers 502 AI_FAILED.
 */
const TONES = ["DEFAULT", "FORMAL", "FRIENDLY", "BRIEF", "OWN"];

export const noticePolishHandlers = [
  http.get("/api/v1/operator/notice-polish", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/notice-polish", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const input = (await request.json().catch(() => null)) as { title?: string; body?: string; tone?: unknown } | null;
    const body = (input?.body ?? "").trim();
    if (!body) return problem(400, "VALIDATION_FAILED");
    if (input?.tone !== undefined && !TONES.includes(input.tone as string)) return problem(400, "VALIDATION_FAILED");
    if (body.includes("실패")) return problem(502, "AI_FAILED");
    return HttpResponse.json(mockPolish((input?.title ?? "").trim(), body, input?.tone as string | undefined));
  }),
];

const CLOSING: Record<string, string> = {
  DEFAULT: "궁금한 점은 가까운 운영진에게 물어봐 주세요.",
  FORMAL: "문의 사항은 가까운 운영진에게 말씀해 주시기 바랍니다.",
  FRIENDLY: "궁금한 건 편하게 운영진한테 물어봐 주세요 😊",
  BRIEF: "문의: 운영진",
  OWN: "궁금한 거 있으면 운영진한테 물어봐요 🙌",
};

export function mockPolish(title: string, body: string, tone = "DEFAULT"): { title: string; body: string; shareText: string } {
  const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
  const changes = lines.filter((line) => /^(·\s*)?\[(변경|추가|취소)\]/.test(line));
  const rest = lines.filter((line) => !/^(·\s*)?\[(변경|추가|취소)\]/.test(line) && line !== "일정이 바뀌었어요.");
  const polishedTitle = changes.length > 0 ? "일정이 바뀌었어요" : title || "안내드려요";
  const polishedBody = [
    changes.length > 0 ? "수련회 일정 일부가 바뀌었어요. 아래 내용을 확인해 주세요." : null,
    changes.length > 0 ? changes.join("\n") : null,
    rest.length > 0 ? rest.join("\n") : null,
    CLOSING[tone] ?? CLOSING.DEFAULT,
  ]
    .filter(Boolean)
    .join("\n\n");
  const shareText = [`[수련회] ${polishedTitle}`, ...(changes.length > 0 ? changes : rest).slice(0, 3), "자세한 내용은 공지에서 확인해 주세요."].join("\n");
  return { title: polishedTitle, body: polishedBody, shareText };
}
