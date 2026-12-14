import { turnOperatorPushOff } from "../pwa/operatorPush";
import { apiRequest } from "./client";

export type OperatorSession = {
  userId: string;
  displayName: string;
  /** The session's verified email (Google), or null when it has none (#606). */
  email: string | null;
};

export function login(body: { userId: string; email?: string }): Promise<OperatorSession> {
  return apiRequest<OperatorSession>("/api/v1/operator/auth/login", {
    method: "POST",
    body,
  });
}

export function getMe(): Promise<OperatorSession> {
  return apiRequest<OperatorSession>("/api/v1/operator/me");
}

/** Push on this browser stops first (#1214), waited for at most 2 seconds, so the next person gets none. */
export async function logout(): Promise<void> {
  await Promise.race([turnOperatorPushOff().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 2000))]);
  return apiRequest<void>("/api/v1/operator/auth/logout", { method: "POST" });
}
