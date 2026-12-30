import type { ChoicePerson, ParticipantChoices, ScheduleChoice, ScheduleChoices } from "../api/scheduleChoices";
import { tableApplications } from "./participantStore";
import { groupPeople } from "./groupStore";

/** Shaped like the 선택 특강 server (DEC-189): one list and its picks per schedule item. */
type Entry = { version: number; open: boolean; choices: ScheduleChoice[]; picks: Map<string, string> };

let entries = new Map<string, Entry>();

export function resetScheduleChoiceStore(): void {
  entries = new Map();
}

export function choiceCountOf(itemId: string): number {
  return entries.get(itemId)?.choices.length ?? 0;
}

function entryOf(itemId: string): Entry {
  let entry = entries.get(itemId);
  if (!entry) entries.set(itemId, (entry = { version: 0, open: false, choices: [], picks: new Map() }));
  return entry;
}

const taken = (entry: Entry, choiceId: string) => [...entry.picks.values()].filter((id) => id === choiceId).length;

/** The item as the timetable has it; the 선택 특강 follows its start and publication. */
export type ChoiceItem = { started: boolean; published: boolean };

export function readChoices(eventId: string, itemId: string, item: ChoiceItem): ScheduleChoices {
  const entry = entryOf(itemId);
  return {
    itemId,
    version: entry.version,
    open: entry.open && !item.started,
    ...item,
    choices: entry.choices.map((choice) => ({ ...choice, picked: taken(entry, choice.choiceId) })),
    unpicked: entry.choices.length === 0 ? 0 : unpickedPeople(eventId, itemId).length,
  };
}

export function unpickedPeople(eventId: string, itemId: string): string[] {
  const entry = entryOf(itemId);
  return tableApplications(eventId).flatMap((row) => (entry.picks.has(row.participantId) ? [] : [row.participantId]));
}

/** The error code, or null once saved. */
export function saveChoices(itemId: string, expectedVersion: number, choices: ScheduleChoice[], dropPicks: boolean): "CONCURRENT_MODIFICATION" | "CONFIRMATION_REQUIRED" | null {
  const entry = entryOf(itemId);
  if (entry.version !== expectedVersion) return "CONCURRENT_MODIFICATION";
  const dropped = [...entry.picks].filter(([, choiceId]) => !choices.some((choice) => choice.choiceId === choiceId));
  if (dropped.length > 0 && !dropPicks) return "CONFIRMATION_REQUIRED";
  for (const [person] of dropped) entry.picks.delete(person);
  entry.choices = choices;
  entry.version += 1;
  return null;
}

/** False without anything to pick from. */
export function setChoicesOpen(itemId: string, open: boolean): boolean {
  const entry = entryOf(itemId);
  if (open && entry.choices.length === 0) return false;
  entry.open = open;
  return true;
}

export function choicePeople(eventId: string, itemId: string): ChoicePerson[] {
  const entry = entryOf(itemId);
  const people = new Map(groupPeople(eventId).map((person) => [person.participantId, person]));
  return tableApplications(eventId)
    .map((row) => ({
      participantId: row.participantId,
      name: people.get(row.participantId)?.name ?? "",
      cohort: people.get(row.participantId)?.cohort ?? null,
      choiceId: entry.picks.get(row.participantId) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/** The error code, or null; a person who already has the choice keeps it. */
export function pick(itemId: string, participantId: string, choiceId: string | null): "RESOURCE_NOT_FOUND" | "CHOICE_FULL" | null {
  const entry = entryOf(itemId);
  if (choiceId === null) {
    entry.picks.delete(participantId);
    return null;
  }
  const choice = entry.choices.find((one) => one.choiceId === choiceId);
  if (!choice) return "RESOURCE_NOT_FOUND";
  if (entry.picks.get(participantId) === choiceId) return null;
  if (taken(entry, choiceId) >= choice.capacity) return "CHOICE_FULL";
  entry.picks.set(participantId, choiceId);
  return null;
}

export function participantChoices(itemId: string, participantId: string, started: boolean): ParticipantChoices {
  const entry = entryOf(itemId);
  const open = entry.open && !started;
  const pickedId = entry.picks.get(participantId) ?? null;
  return {
    itemId,
    open,
    pickedId,
    choices: entry.choices.filter((choice) => open || choice.choiceId === pickedId).map(({ capacity, ...choice }) => ({ ...choice, left: Math.max(0, capacity - taken(entry, choice.choiceId)) })),
  };
}

/** What the participant schedule carries on the item; null while the item has nothing to pick. */
export function choiceOnItem(itemId: string, participantId: string, started: boolean) {
  const entry = entries.get(itemId);
  if (!entry || entry.choices.length === 0) return null;
  const open = entry.open && !started;
  const picked = entry.choices.find((choice) => choice.choiceId === entry.picks.get(participantId));
  if (!open && !picked) return null;
  return { open, asked: open && !picked, picked: picked ? { title: picked.title, speaker: picked.speaker, place: picked.place } : null };
}

/** Mock-click seam: a filled list, with `picked[i]` applicants already on choice i. */
export function seedChoices(eventId: string, itemId: string, choices: ScheduleChoice[], picked: number[], open = true): void {
  const people = tableApplications(eventId).map((row) => row.participantId);
  const entry: Entry = { version: 1, open, choices, picks: new Map() };
  let index = 6;
  picked.forEach((count, at) => {
    for (let n = 0; n < count && index < people.length; n += 1) entry.picks.set(people[index++], choices[at].choiceId);
  });
  entries.set(itemId, entry);
}
