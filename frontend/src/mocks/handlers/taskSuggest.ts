import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like TaskSuggestController (DEC-100). The mock calls no AI: it returns a fixed list so the
 * panel can be seen. `window.sceneMock.taskSuggest.mode` can be set to "failed" or "limit".
 */
export const taskSuggestState: { mode: "ok" | "failed" | "limit" | "empty" } = { mode: "ok" };

function inDays(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const taskSuggestHandlers = [
  http.get("/api/v1/operator/task-suggest", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/task-suggest", ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    if (taskSuggestState.mode === "failed") return problem(502, "AI_FAILED");
    if (taskSuggestState.mode === "limit") return problem(429, "AI_DAILY_LIMIT");
    if (taskSuggestState.mode === "empty") return HttpResponse.json({ suggestions: [] });
    return HttpResponse.json({
      suggestions: [
        { title: "숙소·식당 예약 확인", checklist: ["인원 최종 전달", "식사 시간 확인", "결제 방법 확인"], dueDate: inDays(14) },
        { title: "차량 배차", checklist: ["필요한 차량 수 정하기", "운전자 정하기", "출발 시각 공유"], dueDate: inDays(7) },
        { title: "회비 안내", checklist: ["금액 정하기", "입금 계좌 안내"], dueDate: inDays(21) },
        { title: "프로그램 준비물 정리", checklist: ["조별 활동 물품", "음향·프로젝터 점검"], dueDate: null },
        { title: "안전·응급 대비", checklist: ["가까운 병원 확인", "상비약 챙기기"], dueDate: null },
      ],
    });
  }),
];
