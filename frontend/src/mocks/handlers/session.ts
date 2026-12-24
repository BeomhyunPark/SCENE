import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { localUsers } from "../fixtures/seed";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type OperatorSession = {
  userId: string;
  displayName: string;
};

let operatorSession: OperatorSession | null = null;
/** Dev login email, like the server's session email. /me returns it (#606). */
let sessionEmail: string | null = null;

export function resetOperatorSession(): void {
  operatorSession = null;
  sessionEmail = null;
}

export function currentSessionEmail(): string | null {
  return sessionEmail;
}

export function currentOperator(): OperatorSession | null {
  return operatorSession;
}

export const sessionHandlers = [
  http.post("/api/v1/operator/auth/login", async ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) {
      return forbidden();
    }
    const body = await readJson(request);
    if (!isRecord(body) || typeof body.userId !== "string" || !UUID.test(body.userId)) {
      return problem("VALIDATION_FAILED");
    }
    const user = localUsers.find((candidate) => candidate.userId === body.userId);
    if (!user) {
      return problem("AUTHENTICATION_REQUIRED");
    }
    operatorSession = { userId: user.userId, displayName: user.displayName };
    sessionEmail = typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : null;
    return HttpResponse.json({ ...operatorSession, email: sessionEmail });
  }),
  http.get("/api/v1/operator/me", () => {
    if (!operatorSession) {
      return problem("AUTHENTICATION_REQUIRED");
    }
    return HttpResponse.json({ ...operatorSession, email: sessionEmail });
  }),
  http.post("/api/v1/operator/auth/logout", ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) {
      return forbidden();
    }
    operatorSession = null;
    sessionEmail = null;
    return new HttpResponse(null, { status: 204 });
  }),
  // DEC-161: the mock has one browser, so nothing else to sign out.
  http.post("/api/v1/operator/sessions/sign-out-others", ({ request, cookies }) => {
    if (!csrfMatches(request, cookies)) {
      return forbidden();
    }
    return operatorSession ? new HttpResponse(null, { status: 204 }) : problem("AUTHENTICATION_REQUIRED");
  }),
  // #1406: the screen's "still here". The mock never locks; the screen's own clock does.
  http.post("/api/v1/operator/activity", () =>
    operatorSession ? new HttpResponse(null, { status: 204 }) : problem("AUTHENTICATION_REQUIRED"),
  ),
];

function forbidden(): Response {
  return problem("FORBIDDEN");
}

function problem(code: "FORBIDDEN" | "AUTHENTICATION_REQUIRED" | "VALIDATION_FAILED"): Response {
  const problems = {
    FORBIDDEN: {
      status: 403,
      title: "Forbidden",
      detail: "이 작업은 할 수 없어요.",
    },
    AUTHENTICATION_REQUIRED: {
      status: 401,
      title: "Authentication required",
      detail: "로그인이 필요해요.",
    },
    VALIDATION_FAILED: {
      status: 400,
      title: "Validation failed",
      detail: "입력한 내용이 맞지 않아요.",
    },
  } as const;
  const entry = problems[code];
  return HttpResponse.json(
    {
      type: `urn:scene:problem:${code.toLowerCase().replaceAll("_", "-")}`,
      title: entry.title,
      status: entry.status,
      detail: entry.detail,
      code,
      traceId: "mock-trace",
    },
    {
      status: entry.status,
      headers: { "Content-Type": "application/problem+json" },
    },
  );
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
