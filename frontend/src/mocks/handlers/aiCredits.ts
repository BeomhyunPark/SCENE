import { http, HttpResponse } from "msw";
import { problem } from "../problem";
import { roleIn } from "../operatorStore";
import { currentOperator } from "./session";

/**
 * Shaped like AiCreditController (#857). Fixed numbers so the line can be seen. Open a page with
 * `?mockAiCredits=0` to see the used-up month; the tab keeps it while the app navigates.
 */
function mockRemaining(): number {
  if (typeof window === "undefined") return 1240;
  try {
    const param = new URLSearchParams(window.location.search).get("mockAiCredits");
    if (param !== null) window.sessionStorage.setItem("mockAiCredits", param);
    const kept = window.sessionStorage.getItem("mockAiCredits");
    return kept === null ? 1240 : Math.max(0, Number(kept) || 0);
  } catch {
    return 1240;
  }
}

function mockBalance() {
  const remaining = mockRemaining();
  const today = new Date();
  const next = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { limit: 1900, used: 1900 - remaining, remaining, resetsOn: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-01` };
}

const EVENTS = ["2027년 청년부 겨울수련회", "2026년 성탄 발표회", "2027년 유치부 성경학교"];

/** AI 사용 내역 rows, newest first: minutes ago, feature, credits, event, who (null: before names were kept). */
const USAGE: [number, string, number, number, string | null][] = [
  [2, "ASK", 2, 0, "박서연"],
  [5, "ONE_LINE", 3, 0, "박서연"],
  [20, "TASK_SUGGEST", 18, 0, "김하늘"],
  [50, "NOTICE_POLISH", 4, 1, "이도윤"],
  [1440, "GROUP_AUTO", 42, 0, "김하늘"],
  [1500, "SCHEDULE_DRAFT", 27, 2, "박서연"],
  [1510, "RECEIPT_READ", 6, 1, "박서연"],
  [4400, "NAME_TAG_SUGGEST", 21, 0, null],
  [4450, "TASK_SUGGEST", 0, 0, null],
];

export const aiCreditHandlers = [
  // Shaped like AiUsageController (DEC-164): everyone's for the space's OWNER, one's own (박서연's here) otherwise.
  http.get("/api/v1/operator/ai-usage", ({ request }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const spaceId = new URL(request.url).searchParams.get("spaceId");
    const role = spaceId ? roleIn(spaceId, operator.userId) : undefined;
    if (spaceId && !role) return problem(404, "RESOURCE_NOT_FOUND");
    const owner = role === "OWNER";
    const items = USAGE.map(([minutes, feature, credits, event, userName], index) => ({
      seq: USAGE.length - index,
      createdAt: new Date(Date.now() - minutes * 60_000).toISOString(),
      feature,
      credits,
      eventName: EVENTS[event],
      userName,
    }))
      .filter((item) => owner || item.userName === "박서연")
      .map((item) => (owner ? item : { ...item, userName: null }));
    return HttpResponse.json(
      { items, balance: spaceId ? mockBalance() : null, nextBefore: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }),
  http.get("/api/v1/operator/events/:eventId/ai-credits", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    return HttpResponse.json(mockBalance(), { headers: { "Cache-Control": "no-store" } });
  }),
];
