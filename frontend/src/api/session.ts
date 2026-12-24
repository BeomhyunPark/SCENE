import { currentOperatorPushEndpoint, turnOperatorPushOff } from "../pwa/operatorPush";
import { apiRequest } from "./client";
import { dropKeptChats } from "./keptSheetChat";
import { clearSignedIn } from "./signedInHint";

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
  clearSignedIn();
  dropKeptChats(null);
  await Promise.race([turnOperatorPushOff().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 2000))]);
  return apiRequest<void>("/api/v1/operator/auth/logout", { method: "POST" });
}

/** 다른 기기 모두 로그아웃 (DEC-161): this browser stays signed in and keeps its push. */
export async function signOutOtherDevices(): Promise<void> {
  const keepEndpoint = await currentOperatorPushEndpoint().catch(() => null);
  return apiRequest<void>("/api/v1/operator/sessions/sign-out-others", { method: "POST", body: { keepEndpoint } });
}

/** What deleting one's own account takes with it and what has to happen first (#1394). */
export type OwnAccountDeletion = {
  spaces: { spaceId: string; name: string; role: string; deleted: boolean; events: number }[];
  blocks: { kind: "SPACE_OWNER" | "EVENT_OWNER" | "RECEIVING" | "RUNNING"; spaceName: string | null; eventName: string | null }[];
};

export function getOwnAccountDeletion(): Promise<OwnAccountDeletion> {
  return apiRequest<OwnAccountDeletion>("/api/v1/operator/me/deletion");
}

/** Deletes the signed-in account; the session ends with it. Push on this browser stops first. */
export async function deleteOwnAccount(): Promise<void> {
  clearSignedIn();
  dropKeptChats(null);
  await Promise.race([turnOperatorPushOff().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 2000))]);
  return apiRequest<void>("/api/v1/operator/me/delete", { method: "POST" });
}

/** For the landing and /login: true while the session is alive; a dead one also forgets the mark. */
export function sessionAlive(): Promise<boolean> {
  return getMe().then(
    () => true,
    () => {
      clearSignedIn();
      return false;
    },
  );
}

/** The screen says someone is using it (#1406); 403 OPERATOR_LOCKED once the hour has passed. */
export function pingOperatorActivity(): Promise<void> {
  return apiRequest<void>("/api/v1/operator/activity", { method: "POST" });
}
