import { apiRequest } from "./client";
import { memberQuery } from "./participant";

/**
 * 선택 특강 (DEC-189): what a participant can pick inside one schedule item, each with its own seats.
 * The item's own day and time stay on the timetable; a choice has only a name, a speaker, a place and seats.
 */
export type ScheduleChoice = {
  choiceId: string;
  title: string;
  speaker: string | null;
  place: string | null;
  capacity: number;
};

export type CountedChoice = ScheduleChoice & { picked: number };

export type ScheduleChoices = {
  itemId: string;
  /** Counts saves of the list; 0 before the first. */
  version: number;
  /** Participants can pick and change now. */
  open: boolean;
  /** The item began, so it is closed for good. */
  started: boolean;
  /** Participants have the item on their timetable. Until then nobody can pick or be told. */
  published: boolean;
  choices: CountedChoice[];
  /** People the item is for, there that day, who have not picked. */
  unpicked: number;
};

/** `choiceId` is null for someone who has not picked. */
export type ChoicePerson = { participantId: string; name: string; cohort: string | null; choiceId: string | null };

export const CHOICE_TITLE_MAX = 60;
export const CHOICE_SPEAKER_MAX = 40;
export const CHOICE_PLACE_MAX = 40;
export const CHOICE_CAPACITY_MAX = 9999;
export const CHOICES_MAX = 30;
export const CHOICE_CAPACITY_DEFAULT = 30;

export function newChoice(capacity = CHOICE_CAPACITY_DEFAULT): CountedChoice {
  return { choiceId: crypto.randomUUID(), title: "", speaker: null, place: null, capacity, picked: 0 };
}

const base = (eventId: string, itemId: string) => `/api/v1/operator/events/${eventId}/schedule/items/${itemId}/choices`;

export function getScheduleChoices(eventId: string, itemId: string, signal?: AbortSignal): Promise<ScheduleChoices> {
  return apiRequest<ScheduleChoices>(base(eventId, itemId), { signal });
}

/** `dropPicks`: also when people picked a choice left out; without it that is `409 CONFIRMATION_REQUIRED`. */
export function saveScheduleChoices(eventId: string, itemId: string, expectedVersion: number, choices: ScheduleChoice[], dropPicks: boolean): Promise<ScheduleChoices> {
  return apiRequest<ScheduleChoices>(base(eventId, itemId), {
    method: "PUT",
    body: { expectedVersion, dropPicks, choices: choices.map(({ choiceId, title, speaker, place, capacity }) => ({ choiceId, title, speaker, place, capacity })) },
  });
}

export function openScheduleChoices(eventId: string, itemId: string, open: boolean, notify: boolean): Promise<ScheduleChoices> {
  return apiRequest<ScheduleChoices>(`${base(eventId, itemId)}/open`, { method: "POST", body: { open, notify } });
}

export function getChoicePeople(eventId: string, itemId: string, signal?: AbortSignal): Promise<{ people: ChoicePerson[] }> {
  return apiRequest<{ people: ChoicePerson[] }>(`${base(eventId, itemId)}/people`, { signal });
}

export function placeChoicePerson(eventId: string, itemId: string, participantId: string, choiceId: string | null): Promise<ScheduleChoices> {
  return apiRequest<ScheduleChoices>(`${base(eventId, itemId)}/people/${participantId}`, { method: "PUT", body: { choiceId } });
}

export function remindUnpicked(eventId: string, itemId: string): Promise<{ notifiedCount: number }> {
  return apiRequest<{ notifiedCount: number }>(`${base(eventId, itemId)}/remind`, { method: "POST", body: {} });
}

// ---- participant ----

export type OfferedChoice = Omit<ScheduleChoice, "capacity"> & { left: number };
/** Closed: `choices` holds only what this person picked. */
export type ParticipantChoices = { itemId: string; open: boolean; pickedId: string | null; choices: OfferedChoice[] };

const own = (itemId: string) => `/api/v1/participant/schedule/items/${itemId}/choices`;

export function getParticipantChoices(itemId: string, signal?: AbortSignal, memberId?: string | null): Promise<ParticipantChoices> {
  return apiRequest<ParticipantChoices>(`${own(itemId)}${memberQuery(memberId)}`, { signal });
}

export function pickChoice(itemId: string, choiceId: string, memberId?: string | null): Promise<ParticipantChoices> {
  return apiRequest<ParticipantChoices>(`${own(itemId)}/mine${memberQuery(memberId)}`, { method: "PUT", body: { choiceId } });
}
