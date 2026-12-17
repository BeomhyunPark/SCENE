import { http, HttpResponse } from "msw";
import type { ChatMadeTab, ChatSheet, ChatTurn } from "../../api/sheetChat";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like SheetChatController (#856). The mock calls no AI: it reads the ask for a few words
 * and writes a proposal from the sheet shape it was sent, so the panel can be seen and tested.
 * "실패" answers 502 AI_FAILED, "크레딧" 429 AI_CREDITS_EXHAUSTED. The last request is kept for tests that check what goes out.
 * The conversation of #869 plays through it: "추천" makes a 참가 현황 요약 tab (UNIQUE 방 list), "자동 …
 * 맞지?" answers in words, "바꿔줘" rewrites the tab the conversation made, "예쁘게" styles it.
 */
export let lastSheetChatRequest: { message: string; sheet: ChatSheet; retry?: string; history?: ChatTurn[]; tabs?: ChatMadeTab[] } | null = null;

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
    return HttpResponse.json(conversation(message, input.sheet, input.tabs ?? []) ?? mockProposal(message, input.sheet, input.retry));
  }),
];

/** The 참가 현황 요약 tab: everyone, each 현재 상태, and every room as a UNIQUE list with its count. */
function summaryCells(sheet: ChatSheet, withTransport: boolean): string[][] {
  const person = sheet.columns.find((column) => column.type === "person")?.letter ?? "A";
  const status = sheet.columns.find((column) => column.type === "status");
  const room = sheet.columns.find((column) => column.type === "room");
  const transport = sheet.columns.find((column) => column.label === "가는 편");
  const states = status?.options ?? [];
  const rows: string[][] = [["구분", "인원"], ["전체", `=COUNTA(참가자!${person}:${person})`]];
  for (const state of states) rows.push([state, `=COUNTIF(참가자!${status!.letter}:${status!.letter},"${state}")`]);
  const lists = [room ? { label: "방", letter: room.letter } : null, withTransport && transport ? { label: "가는 편", letter: transport.letter } : null].filter(
    (item): item is { label: string; letter: string } => item !== null,
  );
  lists.forEach((list, index) => {
    const at = 3 + index * 3; // D, G: a column apart
    const name = String.fromCharCode(65 + at);
    const put = (r: number, c: number, text: string) => {
      while (rows.length <= r) rows.push([]);
      while (rows[r].length < c) rows[r].push("");
      rows[r][c] = text;
    };
    put(0, at, list.label);
    put(0, at + 1, "인원");
    put(1, at, `=UNIQUE(참가자!${list.letter}:${list.letter})`);
    for (let r = 1; r <= 12; r++) put(r, at + 1, `=IF(${name}${r + 1}="","",COUNTIF(참가자!${list.letter}:${list.letter},${name}${r + 1}))`);
  });
  return rows;
}

function conversation(message: string, sheet: ChatSheet, tabs: ChatMadeTab[]) {
  const made = tabs[tabs.length - 1];
  if (message.includes("추천")) {
    return {
      kind: "TAB",
      summary: "전체·상태별 인원과 방별 인원을 한눈에 보는 요약 탭이에요. 방은 UNIQUE로 펼쳐서 새 방이 생겨도 들어가요.",
      tabName: "참가 현황 요약",
      cells: summaryCells(sheet, false),
      formats: [],
      rules: [],
    };
  }
  if (/자동|갱신/.test(message)) {
    return { kind: "ANSWER", summary: "네, 참가자 시트의 열 전체를 세서 새 참가자도 자동으로 들어가요. 새 방도 UNIQUE 목록에 생겨요." };
  }
  if (made && /예쁘|디자인/.test(message)) {
    const width = Math.max(...made.cells.map((row) => row.length));
    const last = String.fromCharCode(64 + Math.min(width, 26));
    return {
      kind: "EDIT_TAB",
      summary: "머리행은 굵게 연파랑으로, 전체 행은 회색으로 두고 숫자는 가운데에 맞췄어요. 0명은 회색 글자예요.",
      tabName: made.name,
      newTabName: "",
      cells: [],
      formats: [
        { range: `A1:${last}1`, bold: true, fill: "#e8f0fe", color: "", align: "center" },
        { range: "A2:B2", bold: true, fill: "#f1f3f4", color: "", align: "" },
        { range: "B2:B20", bold: false, fill: "", color: "", align: "center" },
        { range: "E2:E20", bold: false, fill: "", color: "", align: "center" },
      ],
      rules: [{ column: "B", op: "eq", value: "0", fill: "", color: "#5f6368", bold: false }],
    };
  }
  if (made && /바꿔|고쳐/.test(message)) {
    return {
      kind: "EDIT_TAB",
      summary: `'${made.name}' 탭을 고쳤어요. 가는 편도 UNIQUE로 펼쳐서 새 교통편이 생겨도 들어가요.`,
      tabName: made.name,
      newTabName: "",
      cells: summaryCells(sheet, true),
      formats: [],
      rules: [],
    };
  }
  return null;
}

function mockProposal(message: string, sheet: ChatSheet, retry?: string) {
  // "필터": a function the sheet does not have, then a usable formula once told why.
  if (message.includes("필터")) {
    return retry
      ? { kind: "CELLS", summary: "참가자 수를 집계해요.", cells: [["참가자 수", `=COUNTA(A1:A${sheet.participantRows})`]] }
      : { kind: "CELLS", summary: "참가자를 골라요.", cells: [["참가자", "=FILTER(A:A, A:A<>\"\")"]] };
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
        summary: `${source.label}별 인원 표를 새 탭에 만들어요.`,
        tabName: name,
        formats: [],
        rules: [],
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
        summary: state ? "도착 예정이면서 가는 집회 차량을 타는 사람을 집계해요." : "가는 집회 차량을 타는 사람을 집계해요.",
        cells: [["셔틀 타는 도착 예정", formula]],
      };
    }
  }
  if (message.includes("열") && named) {
    return {
      kind: "COLUMN",
      summary: `${named.label}에 답한 사람에게 O를 표시해요.`,
      columnLabel: `${named.label} 확인`,
      formula: `=IF(${named.letter}1="","","O")`,
    };
  }
  if (named && named.values) {
    const letter = named.letter;
    const values = named.values.slice(0, 10);
    return {
      kind: "CELLS",
      summary: `${named.label}별 인원을 집계해요.`,
      cells: [
        [named.label, "인원"],
        ...values.map((value) => [value.value, `=COUNTIF(${letter}:${letter},"${value.value}")`]),
        ["합계", `=SUM(B${start + 1}:B${start + values.length})`],
      ],
    };
  }
  return { kind: "NONE", summary: "이 시트의 열로는 만들 수 없는 부탁이에요." };
}
