import { http, HttpResponse } from "msw";
import type { ChatSheet } from "../../api/sheetChat";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like SheetChatController (#856). The mock calls no AI: it reads the ask for a few words
 * and writes a proposal from the sheet shape it was sent, so the panel can be seen and tested.
 * "실패" answers 502 AI_FAILED, "크레딧" 429 AI_CREDITS_EXHAUSTED. The last request is kept for tests that check what goes out.
 */
export let lastSheetChatRequest: { message: string; sheet: ChatSheet; retry?: string } | null = null;

export const sheetChatHandlers = [
  http.get("/api/v1/operator/sheet-chat", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/roster-sheet/chat", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const input = (await request.json().catch(() => null)) as typeof lastSheetChatRequest;
    const message = input?.message?.trim() ?? "";
    if (!message || message.length > 500 || !input?.sheet) return problem(400, "VALIDATION_FAILED");
    lastSheetChatRequest = input;
    if (message.includes("실패")) return problem(502, "AI_FAILED");
    if (message.includes("크레딧")) return problem(429, "AI_CREDITS_EXHAUSTED");
    return HttpResponse.json(mockProposal(message, input.sheet, input.retry));
  }),
];

function mockProposal(message: string, sheet: ChatSheet, retry?: string) {
  // "필터": a function the sheet does not have, then a usable formula once told why.
  if (message.includes("필터")) {
    return retry
      ? { kind: "CELLS", summary: "참가자 수를 셉니다.", cells: [["참가자 수", `=COUNTA(A1:A${sheet.participantRows})`]] }
      : { kind: "CELLS", summary: "참가자를 고릅니다.", cells: [["참가자", "=FILTER(A:A, A:A<>\"\")"]] };
  }
  const start = sheet.participantRows + sheet.operatorRows + 1;
  const shown = sheet.columns.filter((column) => column.values !== null);
  const named = shown.find((column) => message.includes(column.label.replace(/\s+/g, "").slice(0, 2)));
  if (message.includes("탭")) {
    const source =
      shown.find((item) => /차량|편/.test(item.label) && (item.values?.length ?? 0) > 1) ?? shown.find((item) => item.type === "category");
    if (source?.values) {
      const values = source.values.slice(0, 12);
      const name = message.replace(/\s*탭.*$/, "").trim() || "새 탭";
      return {
        kind: "TAB",
        summary: `${source.label}별 인원 표를 새 탭에 만듭니다.`,
        tabName: name,
        cells: [
          [source.label, "인원", "배정 차량"],
          ...values.map((value) => [value.value, `=COUNTIF(참가자!${source.letter}:${source.letter},"${value.value}")`, ""]),
          ["합계", `=SUM(B2:B${values.length + 1})`, ""],
        ],
      };
    }
  }
  if (message.includes("셔틀")) {
    const ride = shown.find((item) => /셔틀|차량/.test(item.label));
    if (ride) {
      const state = message.includes("도착 예정") ? shown.find((item) => item.values?.some((value) => value.value === "도착 예정")) : undefined;
      const formula = state
        ? `=COUNTIFS(${state.letter}:${state.letter},"도착 예정",${ride.letter}:${ride.letter},"<>")`
        : `=COUNTIF(${ride.letter}:${ride.letter},"<>")`;
      return {
        kind: "CELLS",
        summary: state ? "도착 예정이면서 가는 집회 차량을 타는 사람을 셉니다." : "가는 집회 차량을 타는 사람을 셉니다.",
        cells: [["셔틀 타는 도착 예정", formula]],
      };
    }
  }
  if (message.includes("열") && named) {
    return {
      kind: "COLUMN",
      summary: `${named.label}에 답한 사람에게 O를 표시합니다.`,
      columnLabel: `${named.label} 확인`,
      formula: `=IF(${named.letter}1="","","O")`,
    };
  }
  if (named && named.values) {
    const letter = named.letter;
    const values = named.values.slice(0, 10);
    return {
      kind: "CELLS",
      summary: `${named.label}별 인원을 셉니다.`,
      cells: [
        [named.label, "인원"],
        ...values.map((value) => [value.value, `=COUNTIF(${letter}:${letter},"${value.value}")`]),
        ["합계", `=SUM(B${start + 1}:B${start + values.length})`],
      ],
    };
  }
  return { kind: "NONE", summary: "이 시트의 열로는 만들 수 없는 부탁이에요." };
}
