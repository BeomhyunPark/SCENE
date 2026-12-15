import { apiRequest } from "./client";
import { ApiError } from "./errors";

export type ParticipantMe = {
  participantId: string;
  eventId: string;
  spaceId: string;
  name: string;
};

/** Sign-in without Kakao (DEC-121 §5): name, phone and birth date `YYYYMMDD`. */
export type ParticipantSignIn = { name: string; phone: string; birthDate: string };

/**
 * The Kakao button's address (DEC-121 §6): a page move, not a fetch. The server sends the browser to
 * Kakao and back to the home, the apply form, or the sign-in with `?kakao=`.
 */
export function kakaoStartUrl(eventId: string): string {
  return `/api/v1/public/events/${eventId}/kakao`;
}

/**
 * "카카오로 들어가기" without an event (#1240): the server finds the account's events and sends the
 * browser home (one event), to `/participate?kakao=pick` (several), or `/participate?kakao=…`.
 */
export function kakaoMineUrl(): string {
  return "/api/v1/public/kakao";
}

/** One event of the chooser after `kakao=pick`. */
export type KakaoEvent = { eventId: string; name: string; startDate: string | null; endDate: string | null };

/** The chooser's events. `401` once the ten-minute pick is gone. */
export function getKakaoEvents(signal?: AbortSignal): Promise<KakaoEvent[]> {
  return apiRequest<unknown>("/api/v1/public/kakao/events", { signal }).then((value) => {
    if (!Array.isArray(value)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return value.filter(isRecord).flatMap((row) =>
      typeof row.eventId === "string" && typeof row.name === "string"
        ? [
            {
              eventId: row.eventId,
              name: row.name,
              startDate: typeof row.startDate === "string" ? row.startDate : null,
              endDate: typeof row.endDate === "string" ? row.endDate : null,
            },
          ]
        : [],
    );
  });
}

/** Opens a session in one of the chooser's events; returns where to go. */
export function enterKakaoEvent(eventId: string): Promise<string> {
  return apiRequest<unknown>(`/api/v1/public/kakao/events/${eventId}`, { method: "POST" }).then((value) => {
    if (!isRecord(value) || typeof value.location !== "string") throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return value.location;
  });
}

/** DEC-078 §3. Any wrong part is `PARTICIPANT_LOGIN_FAILED`; five in a row lock the phone. */
export function signInParticipant(eventId: string, input: ParticipantSignIn): Promise<void> {
  return apiRequest(`/api/v1/public/events/${eventId}/participant-sessions`, {
    method: "POST",
    body: { name: input.name, phone: input.phone, birthDate: input.birthDate },
  });
}

export function getParticipantMe(signal?: AbortSignal): Promise<ParticipantMe> {
  return apiRequest<unknown>("/api/v1/participant/me", { signal }).then(parseMe);
}

export function logoutParticipant(): Promise<void> {
  return apiRequest("/api/v1/participant/auth/logout", { method: "POST" });
}

/**
 * "생년월일로 들어오게 하기" (DEC-121 §8). The operator enters the birth date the person told them;
 * the Kakao link is cleared and the person's sessions end. Nothing comes back.
 */
export function setParticipantBirthDate(eventId: string, participantId: string, birthDate: string): Promise<void> {
  return apiRequest(`/api/v1/operator/events/${eventId}/participants/${participantId}/sign-in`, {
    method: "PUT",
    body: { birthDate },
  });
}

/**
 * DEC-130 §5: `?participantId=` on a personal participant read for a family member of a Kakao session;
 * nothing for the signed-in person, so a single person's requests stay as they were.
 */
export function memberQuery(memberId: string | null | undefined): string {
  return memberId ? `?participantId=${encodeURIComponent(memberId)}` : "";
}

/**
 * "한 명 더 신청하기": a Kakao session also gets the apply ticket for the same account. `409 FORM_CLOSED`
 * when applications are not taken now.
 */
export function applyAnotherPerson(): Promise<{ formId: string; kakao: boolean }> {
  return apiRequest<unknown>("/api/v1/participant/people/apply", { method: "POST" }).then((value) => {
    if (!isRecord(value) || typeof value.formId !== "string") throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return { formId: value.formId, kakao: value.kakao === true };
  });
}

function parseMe(value: unknown): ParticipantMe {
  if (
    !isRecord(value) ||
    typeof value.participantId !== "string" ||
    typeof value.eventId !== "string" ||
    typeof value.spaceId !== "string" ||
    typeof value.name !== "string"
  ) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  return {
    participantId: value.participantId,
    eventId: value.eventId,
    spaceId: value.spaceId,
    name: value.name,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
