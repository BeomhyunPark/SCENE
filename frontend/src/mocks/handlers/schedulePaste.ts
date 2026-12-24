import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { readScheduleBoard } from "../scheduleStore";
import { currentOperator } from "./session";
import { suggestionStream } from "./taskSuggest";

/**
 * Shaped like SchedulePasteController (DEC-104). The mock calls no AI: a small line reader turns
 * "N일차" headings and "HH:mm~HH:mm 제목 (장소)" lines into rows and marks them the way the server's
 * code check does, so the table can be seen. A text containing "실패" answers 502 AI_FAILED. Photos
 * (#884) are not read: photo N stands for day N of {@link MOCK_PHOTO_DAYS}.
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
    const input = (await request.json().catch(() => null)) as { text?: string; images?: { mediaType?: string; data?: string }[] } | null;
    const text = (input?.text ?? "").trim();
    const images = Array.isArray(input?.images) ? input.images : [];
    if (text.length > 6000 || (!text && images.length === 0)) return problem(400, "VALIDATION_FAILED");
    if (images.length > 5 || images.some((image) => !["image/jpeg", "image/png", "image/webp"].includes(image?.mediaType ?? "") || !image?.data)) {
      return problem(400, "VALIDATION_FAILED");
    }
    if (text.includes("실패")) return problem(502, "AI_FAILED");
    const board = readScheduleBoard(String(params.eventId), operator.userId);
    const dayCount = "days" in board ? (board.days as unknown[]).length : 0;
    if (dayCount === 0) return problem(409, "CONFLICT");
    // The mock cannot read a photo: each photo stands for one day of a fixed timetable.
    const fromPhotos = images.map((_, index) => MOCK_PHOTO_DAYS[index % MOCK_PHOTO_DAYS.length]).join("\n");
    return HttpResponse.json({ items: mockPasteRows([fromPhotos, text].filter(Boolean).join("\n"), dayCount) });
  }),
  // DEC-149: a fixed day for every event day, or the reference read as above. "실패" answers 502 and
  // "끊김" stops after two rows; `window.sceneMock.scheduleDraft.scheduleDraftState.gapMs` puts a wait before each row.
  http.post("/api/v1/operator/events/:eventId/schedule-draft/stream", async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const input = (await request.json().catch(() => null)) as { text?: string } | null;
    const text = (input?.text ?? "").trim();
    if (text.length > 6000) return problem(400, "VALIDATION_FAILED");
    if (text.includes("실패")) return problem(502, "AI_FAILED");
    const board = readScheduleBoard(String(params.eventId), operator.userId);
    const dayCount = "days" in board ? (board.days as unknown[]).length : 0;
    if (dayCount === 0) return problem(409, "CONFLICT");
    const fromText = mockPasteRows(text, dayCount);
    const rows = fromText.length > 0 ? fromText : mockPasteRows(mockDraft(dayCount), dayCount);
    return suggestionStream(rows as object[], "item", { mode: text.includes("끊김") ? "cut" : "ok", gapMs: scheduleDraftState.gapMs });
  }),
];

export const scheduleDraftState = { gapMs: 0 };

function mockDraft(dayCount: number): string {
  return Array.from({ length: dayCount }, (_, index) => {
    const day = index + 1;
    const morning = day === 1 ? ["09:00~10:00 집합", "10:00~12:00 이동"] : ["08:00~09:00 아침 식사", "09:30~12:00 오전 프로그램"];
    const afternoon =
      day === dayCount ? ["12:00~13:00 점심 식사", "13:00~15:00 이동", "15:00 해산"] : ["12:00~13:00 점심 식사", "14:00~17:00 오후 프로그램", "18:00~19:00 저녁 식사", "19:30~21:00 저녁 모임", "23:00 취침"];
    return [`${day}일차`, ...morning, ...afternoon].join("\n");
  }).join("\n");
}

export const MOCK_PHOTO_DAYS = [
  ["1일차", "14:00~15:00 개회예배 (본당)", "15:30~17:30 레크리에이션 (체육관)", "19:30~21:30 저녁 집회 (본당)"].join("\n"),
  ["2일차", "9:30~12:00 오전 특강 (소강당)", "14:00~17:00 자유 시간", "22:00~23:00 조 모임 (숙소)"].join("\n"),
  ["3일차", "10:00~11:30 파송 예배 (본당)", "13:00 해산"].join("\n"),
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
    const [, rawStart, rawEnd = "", written] = time;
    // #1411: "[한국 시간]" at the end stands for a row the model wrote in Korea time.
    const koreaTime = /\s*\[한국 시간\]$/.test(written);
    const rest = written.replace(/\s*\[한국 시간\]$/, "");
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
      koreaTime,
    });
  }
  return rows.slice(0, 100);
}
