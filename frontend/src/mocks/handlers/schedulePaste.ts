import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { readScheduleBoard } from "../scheduleStore";
import { currentOperator } from "./session";

/**
 * Shaped like SchedulePasteController (DEC-100). The mock calls no AI: a small line reader turns
 * "N일차" headings and "HH:mm~HH:mm 제목 (장소)" lines into rows and marks them the way the server's
 * code check does, so the table can be seen. A text containing "실패" answers 502 AI_FAILED.
 */
export const schedulePasteHandlers = [
  http.get("/api/v1/operator/schedule-paste", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json({ available: true }, { headers: { "Cache-Control": "no-store" } });
  }),
  http.post("/api/v1/operator/events/:eventId/schedule-paste", async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const input = (await request.json().catch(() => null)) as { text?: string } | null;
    const text = (input?.text ?? "").trim();
    if (!text || text.length > 6000) return problem(400, "VALIDATION_FAILED");
    if (text.includes("실패")) return problem(502, "AI_FAILED");
    const board = readScheduleBoard(String(params.eventId), operator.userId);
    const dayCount = "days" in board ? (board.days as unknown[]).length : 0;
    if (dayCount === 0) return problem(409, "CONFLICT");
    return HttpResponse.json({ items: mockPasteRows(text, dayCount) });
  }),
];

const CATEGORY: [RegExp, string][] = [
  [/예배|집회|찬양|기도/, "WORSHIP"],
  [/아침|점심|저녁|식사|간식/, "MEAL"],
  [/조\s*모임|나눔/, "GROUP"],
  [/자유|취침|휴식|씻/, "FREE"],
  [/이동|출발|도착|집합|해산|버스/, "MOVE"],
  [/강의|레크|특강|세미나|프로그램/, "PROGRAM"],
];

function clock(raw: string): string | null {
  const m = /^(오전|오후)?\s*(\d{1,2})(?::(\d{2})|시\s*(반|(\d{1,2})분)?)?$/.exec(raw.trim());
  if (!m) return null;
  let hour = Number(m[2]);
  const minute = m[3] ? Number(m[3]) : m[4] === "반" ? 30 : m[5] ? Number(m[5]) : 0;
  if (m[1] === "오후" && hour < 12) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function mockPasteRows(text: string, dayCount: number) {
  const rows: unknown[] = [];
  let day: string = "1";
  for (const line of text.split("\n").map((value) => value.trim()).filter(Boolean)) {
    const heading = /^(\d+)\s*일차/.exec(line);
    const time = /^((?:오전|오후)?\s*\d{1,2}(?::\d{2}|시(?:\s*(?:반|\d{1,2}분))?)?)\s*(?:[~-]\s*((?:오전|오후)?\s*\d{1,2}(?::\d{2}|시(?:\s*(?:반|\d{1,2}분))?)?))?\s+(.+)$/.exec(
      heading ? line.slice(heading[0].length).trim() : line,
    );
    if (heading) day = heading[1];
    if (!time) continue;
    const [, rawStart, rawEnd = "", rest] = time;
    const place = /\(([^)]+)\)\s*$/.exec(rest) ?? /\/\s*(.+)$/.exec(rest);
    const title = (place ? rest.slice(0, place.index) : rest).trim();
    const start = clock(rawStart);
    const end = rawEnd ? clock(rawEnd) : null;
    const dayNumber = Number(day);
    const problems: string[] = [];
    if (dayNumber < 1 || dayNumber > dayCount) problems.push("DAY_OUT_OF_PERIOD");
    if (!start) problems.push("START_UNKNOWN");
    if (rawEnd && !end) problems.push("END_UNKNOWN");
    else if (start && end && end <= start) problems.push("END_NOT_AFTER_START");
    if (!title) problems.push("TITLE_REQUIRED");
    rows.push({
      day: problems.includes("DAY_OUT_OF_PERIOD") ? null : dayNumber,
      startTime: start,
      endTime: end,
      title,
      place: place ? place[1].trim() : null,
      category: CATEGORY.find(([pattern]) => pattern.test(title))?.[1] ?? "OTHER",
      problems,
      original: { day, startTime: rawStart.trim(), endTime: rawEnd.trim() },
    });
  }
  return rows.slice(0, 100);
}
