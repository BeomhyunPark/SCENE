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
 * DEC-130: the people one guardian can see. A Kakao session lists everyone of the same Kakao account
 * with a current application (the signed-in person included); another session only itself.
 * `applyFormId` is the form while it takes applications now, else null.
 */
export type ParticipantPeople = {
  people: { participantId: string; name: string }[];
  kakao: boolean;
  applyFormId: string | null;
};

export function getParticipantPeople(signal?: AbortSignal): Promise<ParticipantPeople> {
  return apiRequest<unknown>("/api/v1/participant/people", { signal }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.people)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return {
      people: value.people.flatMap((item: unknown) =>
        isRecord(item) && typeof item.participantId === "string" && typeof item.name === "string"
          ? [{ participantId: item.participantId, name: item.name }]
          : [],
      ),
      kakao: value.kakao === true,
      applyFormId: typeof value.applyFormId === "string" ? value.applyFormId : null,
    };
  });
}

/** Opens a session for another person of the same Kakao account; the old one ends. `404` for anyone else. */
export function switchParticipant(participantId: string): Promise<void> {
  return apiRequest("/api/v1/participant/people/switch", { method: "POST", body: { participantId } });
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
