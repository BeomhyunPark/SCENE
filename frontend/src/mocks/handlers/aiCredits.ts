import { http, HttpResponse } from "msw";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like AiCreditController (#857). Fixed numbers so the line can be seen. Open a page with
 * `?mockAiCredits=0` to see the used-up month; the tab keeps it while the app navigates.
 */
function mockRemaining(): number {
  if (typeof window === "undefined") return 2340;
  try {
    const param = new URLSearchParams(window.location.search).get("mockAiCredits");
    if (param !== null) window.sessionStorage.setItem("mockAiCredits", param);
    const kept = window.sessionStorage.getItem("mockAiCredits");
    return kept === null ? 2340 : Math.max(0, Number(kept) || 0);
  } catch {
    return 2340;
  }
}

export const aiCreditHandlers = [
  http.get("/api/v1/operator/events/:eventId/ai-credits", () => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const remaining = mockRemaining();
    const today = new Date();
    const next = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    const pad = (n: number) => String(n).padStart(2, "0");
    return HttpResponse.json(
      { limit: 3000, used: 3000 - remaining, remaining, resetsOn: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-01` },
      { headers: { "Cache-Control": "no-store" } },
    );
  }),
];
