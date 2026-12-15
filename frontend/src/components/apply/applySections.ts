import type { FormField } from "../../api/forms";

export type SectionKey = "PERSON" | "SCHEDULE" | "TRAVEL" | "MORE" | "CONFIRM";

export const SECTION_TITLES: Record<SectionKey, string> = {
  PERSON: "참가자",
  SCHEDULE: "일정",
  TRAVEL: "이동",
  MORE: "그 밖에",
  CONFIRM: "확인",
};

const BY_KEY: Record<string, SectionKey> = {
  NAME: "PERSON",
  PHONE: "PERSON",
  COHORT: "PERSON",
  GENDER: "PERSON",
  MIDDLE_GROUP: "PERSON",
  CELL: "PERSON",
  NEWCOMER: "PERSON",
  ATTENDANCE: "SCHEDULE",
  ARRIVAL_AT: "SCHEDULE",
  DEPARTURE_AT: "SCHEDULE",
  ARRIVAL_SLOT: "SCHEDULE",
  DEPARTURE_SLOT: "SCHEDULE",
  LODGING: "SCHEDULE",
  NO_LODGING: "SCHEDULE",
  MEALS: "SCHEDULE",
  PARTIAL_NOTE: "SCHEDULE",
  TRANSPORT_IN: "TRAVEL",
  SHUTTLE_IN: "TRAVEL",
  CARPOOL_OFFER: "TRAVEL",
  CARPOOL_SEATS: "TRAVEL",
  CARPOOL_AREA: "TRAVEL",
  CARPOOL_NOTE: "TRAVEL",
  MOBILITY_IN: "TRAVEL",
  TRANSPORT_OUT: "TRAVEL",
  SHUTTLE_OUT: "TRAVEL",
  MOBILITY_OUT: "TRAVEL",
  CONSENT: "CONFIRM",
};

export type Section = { key: SectionKey; fields: FormField[] };

/**
 * The shown questions in cards: who, when, how they come, the operator's other questions, and the
 * consent last. A question the operator added joins the card of the question before it (or 그 밖에
 * after the consent), so their order stays. Cards keep the order they first appear in, with 확인 last.
 */
/** `birthDate`: the 생년월일 box goes in 확인 too (without Kakao), so the card shows even with no consent. */
export function applySections(shown: FormField[], birthDate: boolean): Section[] {
  const sections = new Map<SectionKey, FormField[]>();
  let previous: SectionKey | null = null;
  for (const field of shown) {
    const own = BY_KEY[field.systemKey ?? ""] ?? BY_KEY[field.presetKey ?? ""] ?? null;
    const key: SectionKey = own ?? (previous === null ? "PERSON" : previous === "CONFIRM" ? "MORE" : previous);
    const list = sections.get(key) ?? [];
    list.push(field);
    sections.set(key, list);
    previous = key;
  }
  const out = [...sections].map(([key, fields]) => ({ key, fields })).filter((section) => section.key !== "CONFIRM");
  const confirm = sections.get("CONFIRM") ?? [];
  if (confirm.length > 0 || birthDate) out.push({ key: "CONFIRM", fields: confirm });
  return out;
}
