import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { currentOperator } from "./session";
import { operatorRequests } from "../operatorStore";
import { taskDetail } from "../taskStore";

/**
 * Shaped like TaskSuggestController (DEC-100). The mock calls no AI: it returns a fixed list so the
 * panel can be seen. `window.sceneMock.taskSuggest.mode` can be set to "failed", "limit",
 * "empty" or "cut" (stops after two tasks), and `gapMs` puts a wait before each task.
 */
export const taskSuggestState: { mode: "ok" | "failed" | "limit" | "empty" | "cut"; gapMs: number } = { mode: "ok", gapMs: 0 };

function inDays(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Server-sent events as AiEventStream.java writes them (#1363). */
export function suggestionStream(tasks: object[], name = "task", { mode, gapMs } = taskSuggestState): HttpResponse<ReadableStream> {
  const encoder = new TextEncoder();
  const events = [
    ...(mode === "cut" ? tasks.slice(0, 2) : tasks).map((task) => [name, task] as const),
    mode === "cut" ? (["failed", { code: "AI_FAILED" }] as const) : (["done", {}] as const),
  ];
  const body = new ReadableStream({
    async start(controller) {
      for (const [event, data] of events) {
        if (gapMs > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      }
      controller.close();
    },
  });
  return new HttpResponse(body, { headers: { "Content-Type": "text/event-stream" } });
}

function checklistItems(existing: string[]) {
  const taken = new Set(existing.map((label) => label.replace(/\s+/g, "")));
  const items = ["필요한 수량 정하기", "업체 견적 받기", "담당자와 일정 확인", "결제 방법 확인", "받은 물품 확인하기"];
  return HttpResponse.json({ items: items.filter((label) => !taken.has(label.replace(/\s+/g, ""))) });
}

export const taskSuggestHandlers = [
  http.get("/api/v1/operator/task-suggest", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/task-suggest/stream", ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    if (taskSuggestState.mode === "failed") return problem(502, "AI_FAILED");
    if (taskSuggestState.mode === "limit") return problem(429, "AI_DAILY_LIMIT");
    if (taskSuggestState.mode === "empty") return suggestionStream([]);
    return suggestionStream([
        { title: "숙소·식당 예약 확인", checklist: ["인원 최종 전달", "식사 시간 확인", "결제 방법 확인"], dueDate: inDays(14) },
        { title: "차량 배차", checklist: ["필요한 차량 수 정하기", "운전자 정하기", "출발 시각 공유"], dueDate: inDays(7) },
        { title: "회비 안내", checklist: ["금액 정하기", "입금 계좌 안내"], dueDate: inDays(21) },
        { title: "프로그램 준비물 정리", checklist: ["조별 활동 물품", "음향·프로젝터 점검"], dueDate: null },
        { title: "안전·응급 대비", checklist: ["가까운 병원 확인", "상비약 챙기기"], dueDate: null },
    ]);
  }),
  // #1072: a fixed list without the items the task already has. Same modes as above.
  http.post("/api/v1/operator/events/:eventId/tasks/:taskId/checklist-suggest", ({ request, cookies, params }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const task = taskDetail(String(params.eventId), String(params.taskId), operator.userId);
    if ("code" in task) return problem(task.status, task.code);
    if (taskSuggestState.mode === "failed") return problem(502, "AI_FAILED");
    if (taskSuggestState.mode === "limit") return problem(429, "AI_DAILY_LIMIT");
    if (taskSuggestState.mode === "empty") return HttpResponse.json({ items: [] });
    return checklistItems(task.checklist.items.map((item) => item.label));
  }),
  // #1459: the same for a task still being written on the create screen.
  http.post("/api/v1/operator/events/:eventId/tasks/checklist-suggest", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const body = (await request.json()) as { title: string; checklist: string[] };
    operatorRequests.push({ method: "POST", url: new URL(request.url).pathname, body });
    if (taskSuggestState.mode === "failed") return problem(502, "AI_FAILED");
    if (taskSuggestState.mode === "limit") return problem(429, "AI_DAILY_LIMIT");
    if (taskSuggestState.mode === "empty") return HttpResponse.json({ items: [] });
    return checklistItems(body.checklist);
  }),
];
