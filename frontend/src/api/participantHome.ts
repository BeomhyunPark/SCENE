import { parseSeats, type ParticipantSeat } from "./capacity";
import { parseWordKeys, type EventWordKeys } from "./eventWords";
import { apiRequest } from "./client";
import { parseEmergencyContacts, type EmergencyContact } from "./emergencyContacts";
import { ApiError } from "./errors";

/**
 * `GET /participant/home` and `GET /participant/updates` (DEC-080, participant-home-contract §3·§4).
 * The screen decides tabs and cards from `features` and `updates` only, never from the event type.
 */
/** `mealOrder` is not read: meal order is out of the January scope (user decision 2026-11-20). */
export type ParticipantFeatureKey = "schedule" | "notices" | "groups" | "rooms" | "rides" | "checkin" | "wrapup" | "questions";
/**
 * `rides` (DEC-118) is present only when vehicles were published: an event that does not use them has no key and no
 * trace on any participant screen (§15).
 */
export type ParticipantFeatures = Record<Exclude<ParticipantFeatureKey, "rides" | "checkin" | "wrapup" | "questions">, boolean> & {
  rides?: boolean;
  /** 도착 QR and 설문 follow the operator's 체크인 and 설문·회고 features (#1028). Absent counts as off. */
  checkin?: boolean;
  wrapup?: boolean;
  /** 회비 card (DEC-132): present only while the feature is on and an amount is set. */
  fees?: boolean;
  /** 질문 (DEC-157): present only while the feature is on. It shows inside the 공지 tab. */
  questions?: boolean;
};

export type ParticipantEventStatus = "DRAFT" | "ACTIVE" | "ENDED" | "ARCHIVED";

/**
 * Card versions. Values are only compared for difference (§4), never for size. A key the screen does
 * not know is dropped here, so a newer server cannot break an older screen.
 */
export const FEED_KEYS = [
  "home",
  "schedule",
  "notices",
  "group",
  "rooms",
  "rides",
  "checkIn",
  "application",
  "fee",
] as const;
export type FeedKey = (typeof FEED_KEYS)[number];

export type ParticipantUpdates = {
  versions: Partial<Record<FeedKey, number>>;
  notifications: { latestSeq: number; unreadCount: number } | null;
  /** Server-chosen seconds to the next check, kept within 10–300 (§4). */
  pollAfterSeconds: number;
  /** For "지금·다음 일정" (§6): phone clock + (serverTime − phone time when received). */
  serverTime: string | null;
};

export type ParticipantHome = {
  event: {
    eventId: string;
    name: string;
    status: ParticipantEventStatus;
    startDate: string | null;
    endDate: string | null;
    place: string | null;
    timeZone: string;
    /** 또래·집회·조 words (#1302). */
    words: EventWordKeys;
    /** 띄엄띄엄 날짜 (#1324): every event date when a day is left out; else null. */
    dates: string[] | null;
    /** 포스터 (DEC-174) for the picture kept after the event; null without one or from an older server. */
    posterId: string | null;
  };
  participant: { name: string; applicationStatus: "SUBMITTED" | "WAITING" | "NONE" };
  /** The form's completion notice now, plain text, or null. */
  completionNotice: string | null;
  features: ParticipantFeatures;
  updates: ParticipantUpdates | null;
  /**
   * DEC-130 §5: everyone this session covers, oldest first (the signed-in person included). One entry
   * for almost everyone; a Kakao guardian of several children has one per child. Empty when absent.
   */
  family: FamilyMember[];
  /** The form while it takes applications now ("한 명 더 신청하기"), else null. */
  applyFormId: string | null;
  /** 정원 (DEC-158): family members still waiting for a seat, by participant id. Empty when all are in. */
  seats: Record<string, ParticipantSeat>;
  /** 비상 연락 (DEC-160): the operator's lines while the event runs. Empty when none or from an older server. */
  emergencyContacts: EmergencyContact[];
};

export type FamilyMember = { participantId: string; name: string };

/** Server default (DEC-080 Follow-up #425): ±20% keeps a change within 30 s. Used only when absent. */
export const DEFAULT_POLL_SECONDS = 25;
const MIN_POLL_SECONDS = 10;
const MAX_POLL_SECONDS = 300;

export function getParticipantHome(signal?: AbortSignal): Promise<ParticipantHome> {
  return apiRequest<unknown>("/api/v1/participant/home", { signal }).then(parseHome);
}

export function getParticipantUpdates(signal?: AbortSignal): Promise<ParticipantUpdates> {
  return apiRequest<unknown>("/api/v1/participant/updates", { signal }).then((value) => {
    const updates = parseUpdates(value);
    if (!updates) throw unexpected();
    return updates;
  });
}

export function parseHome(value: unknown): ParticipantHome {
  if (!isRecord(value) || !isRecord(value.event)) throw unexpected();
  const event = value.event;
  if (typeof event.name !== "string") throw unexpected();
  const participant = isRecord(value.participant) ? value.participant : {};
  const features = isRecord(value.features) ? value.features : {};
  return {
    event: {
      eventId: typeof event.eventId === "string" ? event.eventId : "",
      name: event.name,
      status: isStatus(event.status) ? event.status : "ACTIVE",
      startDate: stringOrNull(event.startDate),
      endDate: stringOrNull(event.endDate),
      place: stringOrNull(event.place),
      timeZone: typeof event.timeZone === "string" && event.timeZone ? event.timeZone : "Asia/Seoul",
      words: parseWordKeys(event.words),
      dates: Array.isArray(event.dates) && event.dates.every((day) => typeof day === "string") ? (event.dates as string[]) : null,
      posterId: stringOrNull(event.posterId),
    },
    participant: {
      name: typeof participant.name === "string" ? participant.name : "",
      applicationStatus:
        participant.applicationStatus === "NONE" ? "NONE" : participant.applicationStatus === "WAITING" ? "WAITING" : "SUBMITTED",
    },
    completionNotice: completionText(value),
    features: {
      schedule: features.schedule === true,
      notices: features.notices === true,
      groups: features.groups === true,
      rooms: features.rooms === true,
      // A missing key reads as on: only an explicit false hides the card (#1028).
      checkin: features.checkin !== false,
      wrapup: features.wrapup !== false,
      ...(features.rides === true ? { rides: true } : {}),
      ...(features.fees === true ? { fees: true } : {}),
      ...(features.questions === true ? { questions: true } : {}),
    },
    updates: parseUpdates(value.updates),
    family: Array.isArray(value.family)
      ? value.family.flatMap((item: unknown) =>
          isRecord(item) && typeof item.participantId === "string" && typeof item.name === "string"
            ? [{ participantId: item.participantId, name: item.name }]
            : [],
        )
      : [],
    applyFormId: stringOrNull(value.applyFormId),
    seats: parseSeats(value.seats),
    emergencyContacts: parseEmergencyContacts(value.emergencyContacts) ?? [],
  };
}

/**
 * The one place that reads the completion notice from `home`: `completionNotice`, a string or null
 * (api.md, DEC-080 Follow-up #423). A blank text is no notice.
 */
export function completionText(home: Record<string, unknown>): string | null {
  const plain = home.completionNotice;
  return typeof plain === "string" && plain.trim().length > 0 ? plain : null;
}

export function parseUpdates(value: unknown): ParticipantUpdates | null {
  if (!isRecord(value)) return null;
  const versions: Partial<Record<FeedKey, number>> = {};
  for (const key of FEED_KEYS) {
    const item = value[key];
    if (typeof item === "number" && Number.isFinite(item)) versions[key] = item;
  }
  const notifications = isRecord(value.notifications)
    ? {
        latestSeq: numberOr(value.notifications.latestSeq, 0),
        unreadCount: numberOr(value.notifications.unreadCount, 0),
      }
    : null;
  return {
    versions,
    notifications,
    pollAfterSeconds: clampPoll(value.pollAfterSeconds),
    serverTime: typeof value.serverTime === "string" ? value.serverTime : null,
  };
}

function clampPoll(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_POLL_SECONDS;
  return Math.min(MAX_POLL_SECONDS, Math.max(MIN_POLL_SECONDS, value));
}

function isStatus(value: unknown): value is ParticipantEventStatus {
  return value === "DRAFT" || value === "ACTIVE" || value === "ENDED" || value === "ARCHIVED";
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}
