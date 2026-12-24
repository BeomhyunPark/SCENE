import type { FormField } from "../../api/forms";
import { visibleFields, type RawAnswers } from "./answerModel";
import { ARRIVAL, DEPARTURE } from "./attendanceRange";

/** Asked once the days are known: which vehicles run, and the nights, depend on them. */
const AFTER_DAYS = new Set(["TRANSPORT_IN", "TRANSPORT_OUT", "NO_LODGING"]);

/** The questions about a child, as a 교사 answers the same ones about themselves. */
const OWN_WORDS: Readonly<Record<string, string>> = { "아이 이름": "이름", "보호자 전화": "전화" };

/**
 * The questions as the participant reads them (#1384): `visibleFields`, less what a partial attendee
 * cannot answer yet or has no use for, with 이름·전화 worded for a 교사. A screen aid: what is sent and
 * what the server checks stay the same, and 도착·출발 or the days are asked first either way.
 */
export function screenFields(fields: FormField[], raw: RawAnswers): FormField[] {
  const shown = visibleFields(fields, raw);
  const byKey = new Map(shown.map((field) => [field.presetKey, field]));
  const chosen = (key: string) => {
    const field = byKey.get(key);
    return field && raw[field.fieldId];
  };
  const arrival = chosen(ARRIVAL)?.optionId;
  const departure = chosen(DEPARTURE)?.optionId;
  // An optional question may stay empty, so nothing waits for it.
  const daysOpen = ["ATTENDANCE", ARRIVAL, DEPARTURE, "MEALS"].some((key) => {
    const answer = chosen(key);
    return byKey.get(key)?.required && !(answer?.optionId || answer?.optionIds?.length);
  });
  // Arriving and leaving on one day, there is no night to skip.
  const sameDay = arrival && departure && dayOf(arrival) === dayOf(departure);
  const staff = chosen("ROLE")?.optionId === "opt_staff";
  return shown
    .filter((field) => !(daysOpen && AFTER_DAYS.has(field.presetKey ?? "")) && !(sameDay && field.presetKey === "NO_LODGING"))
    .map((field) => {
      const own = staff && field.kind === "SYSTEM" ? OWN_WORDS[field.label] : undefined;
      return own ? { ...field, label: own } : field;
    });
}

/** The day of a slot id: `opt_d2_lunch` is `opt_d2`. */
function dayOf(slotId: string): string {
  return slotId.slice(0, slotId.lastIndexOf("_"));
}
