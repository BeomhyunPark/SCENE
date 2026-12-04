import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like RetrospectiveDraftController (DEC-101). The mock does not call any AI: it returns a
 * fixed draft so the screen can be seen.
 */
export const MOCK_RETROSPECTIVE_DRAFT = [
  "잘된 점",
  "- 신청한 48명 중 45명이 도착했어요(94%).",
  "- 공지 6개를 행사 전에 미리 냈어요.",
  "",
  "아쉬운 점",
  "- 일정을 처음 공개한 뒤 4번 다시 공개했고, 그중 3번이 식사 시각이었어요.",
  "- 마감일이 있는 준비 업무 10개 중 3개가 마감을 넘겼어요.",
  "",
  "다음에는",
  "- 식사 시각은 숙소와 미리 확정한 뒤 공개해요.",
  "- 마감이 지난 업무는 그 주에 담당자와 함께 다시 정해요.",
].join("\n");

export const retrospectiveDraftHandlers = [
  http.get("/api/v1/operator/retrospective-draft", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/retrospective-draft", ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ text: MOCK_RETROSPECTIVE_DRAFT });
  }),
];
